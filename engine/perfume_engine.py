"""Perfume recommendation engine: the Python version of the contract in docs/api-contract.md.

Two public functions, wrapped later by the API:
    interpret(text, answers, removed)  -> what the engine understood (chips) and still needs (blanks)
    recommend(answers, chips)          -> the top 3 perfumes, with a score breakdown and an explanation

How a request is scored (see engine/notebooks/02 to 04 for the experiments behind each choice):
1. Understand: rules for numbers and fixed phrases (budget, gender, negation, strength words),
   exact names for accords and notes, and the SBERT model for what is not written literally
   (close words such as "lemony" -> citrus, and the season of an indirect sentence).
2. Filter: strict budget, and accords or notes the user does not want.
3. Score each perfume from 0 to 1 per signal: description (version B: best sentence of the
   description), scent (accords, notes, families), season, occasion, intensity, emotion.
4. Combine: weighted mean over the signals the request actually asks for.
5. Explain: a sentence built from the scores (no LLM).
"""
from __future__ import annotations

import hashlib
import re
from functools import lru_cache
from pathlib import Path

import numpy as np
import pandas as pd
from sentence_transformers import SentenceTransformer

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "processed" / "perfumes.csv"
CACHE = Path(__file__).resolve().parent / "cache"
MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

# ---------- Constants (starting values, see the notebooks for how they were chosen) ----------

# Weights of the signals. Only the signals a request asks for are used, then divided by their sum.
WEIGHTS = {"description": 0.40, "family": 0.25, "season": 0.10, "occasion": 0.10, "intensity": 0.10, "emotion": 0.05}
SEASON_THRESHOLD = 0.25   # notebook 03: below this, no season is guessed
WORD_THRESHOLD = 0.65     # a word close enough to an accord name counts as that accord ("lemony" -> citrus)
AVOID_STRENGTH = 0.6      # an avoided accord removes perfumes where it is at least this strong
GENDER_PENALTY = 0.7      # a perfume made for the other gender is kept, but ranked lower
NICE_WEIGHT = 0.5         # "ideally vanilla": a nice-to-have accord or note counts half
NICE_FAMILY = 0.75        # a nice-to-have family scales its score by 0.75
FAMILY_CREDIT = 0.6       # "woody" also gives some credit to the other accords of its family

# Fuzzy budget: same constants as web/src/lib/fuzzy.ts.
TOLERANCE = {"strict": 0.0, "around": 0.25, "flexible": 0.5}
BUDGET_PHRASE = {"strict": "under", "around": "around", "flexible": "flexible around"}
FLOOR = 0.5
TIER_PRICE = {"budget": 60, "mid-range": 140, "luxury": 300}
_SOFT = r"(?:(?:flexible|flexibly|loosely)\s+)?(?:(?:around|about|roughly|approximately|approx\.?|ideally|max(?:imum)?)\s+)?"
_LIMIT = r"(?:(?:under|below|less than|max|up to)\s*)?"
_UNIT = r"(?:\$|usd|dollars?|€|eur|euros?)"
_ISH = r"(?:\s*-?ish)?"
BUDGET_RE = re.compile(
    r"no budget limit|any budget|price doesn'?t matter"
    rf"|{_SOFT}{_LIMIT}(?:~\s*)?\$\s*(\d{{2,4}}){_ISH}"
    rf"|{_SOFT}{_LIMIT}(\d{{2,4}})\s*{_UNIT}{_ISH}"
    rf"|{_SOFT}(?:under|below|less than|max|up to)\s+(\d{{2,4}}){_ISH}",
    re.I,
)
FLEX_WORDS = re.compile(r"\b(?:flexible|flexibly|loosely)\b", re.I)
SOFT_WORDS = re.compile(r"\b(?:around|about|roughly|approximately|approx\.?|ideally|ish|max(?:imum)?\s+around)\b|~", re.I)

# "ideally vanilla", "a touch of rose": nice to have (same rule as web/src/lib/importance.ts).
NICE_BEFORE = re.compile(r"\b(?:ideally|maybe|perhaps|possibly|a (?:bit|touch|hint) (?:of )?|slightly|a little|if possible)\s*$", re.I)
NEGATION = re.compile(r"\b(?:not|no|without|avoid|hate|nothing|never|isn'?t|aren'?t|don'?t want)\s+(?:(?:too much|too|overly|very|so|any|heavy on|heavy|much)\s+)?", re.I)

# Everyday words for accords (exact accord and note names are matched directly).
ALIASES = {
    "citrusy": "citrus", "lemony": "citrus", "zesty": "citrus", "flowery": "floral", "flower": "floral",
    "flowers": "floral", "fruit": "fruity", "fruits": "fruity", "spice": "warm spicy", "spices": "warm spicy",
    "spicy": "warm spicy", "sugary": "sweet", "smoke": "smoky", "leathery": "leather", "wood": "woody",
    "woods": "woody", "sea": "aquatic", "ocean": "aquatic", "beach": "aquatic", "herbs": "herbal",
    "herby": "herbal", "earth": "earthy", "powder": "powdery", "clean": "soapy", "soap": "soapy",
    "creamy": "lactonic", "milky": "lactonic", "boozy": "alcohol", "musk": "musky", "gourmand": "sweet",
}
# Accord -> family: same dictionary as data/01_raw_data_processing.ipynb (section 6).
ACCORD_TO_FAMILY = {
    # Citrus
    "citrus": "Citrus",
    # Fruity
    "fruity": "Fruity",
    "tropical": "Fruity",
    "cherry": "Fruity",
    "pear": "Fruity",
    "sour": "Fruity",
    # Floral
    "floral": "Floral",
    "white floral": "Floral",
    "yellow floral": "Floral",
    "rose": "Floral",
    "iris": "Floral",
    "violet": "Floral",
    "tuberose": "Floral",
    # Sweet & Gourmand
    "sweet": "Sweet & Gourmand",
    "vanilla": "Sweet & Gourmand",
    "caramel": "Sweet & Gourmand",
    "chocolate": "Sweet & Gourmand",
    "cacao": "Sweet & Gourmand",
    "coffee": "Sweet & Gourmand",
    "honey": "Sweet & Gourmand",
    "almond": "Sweet & Gourmand",
    "nutty": "Sweet & Gourmand",
    "coconut": "Sweet & Gourmand",
    "lactonic": "Sweet & Gourmand",
    "coca-cola": "Sweet & Gourmand",
    "savory": "Sweet & Gourmand",
    "rum": "Sweet & Gourmand",
    "whiskey": "Sweet & Gourmand",
    # Spicy
    "warm spicy": "Spicy",
    "soft spicy": "Spicy",
    "fresh spicy": "Spicy",
    "cinnamon": "Spicy",
    "anis": "Spicy",
    # Amber & Resins
    "amber": "Amber & Resins",
    "balsamic": "Amber & Resins",
    "beeswax": "Amber & Resins",
    # Woods & Mosses
    "woody": "Woods & Mosses",
    "oud": "Woods & Mosses",
    "patchouli": "Woods & Mosses",
    "mossy": "Woods & Mosses",
    "earthy": "Woods & Mosses",
    # Aromatic & Green
    "aromatic": "Aromatic & Green",
    "alcohol": "Aromatic & Green",
    "herbal": "Aromatic & Green",
    "lavender": "Aromatic & Green",
    "green": "Aromatic & Green",
    "camphor": "Aromatic & Green",
    "cannabis": "Aromatic & Green",
    "terpenic": "Aromatic & Green",
    # Fresh & Aquatic
    "fresh": "Fresh & Aquatic",
    "aquatic": "Fresh & Aquatic",
    "marine": "Fresh & Aquatic",
    "salty": "Fresh & Aquatic",
    "ozonic": "Fresh & Aquatic",
    "mineral": "Fresh & Aquatic",
    "metallic": "Fresh & Aquatic",
    # Musky & Powdery
    "musky": "Musky & Powdery",
    "powdery": "Musky & Powdery",
    "soapy": "Musky & Powdery",
    "aldehydic": "Musky & Powdery",
    # Leather & Smoky
    "leather": "Leather & Smoky",
    "smoky": "Leather & Smoky",
    "tobacco": "Leather & Smoky",
    "animalic": "Leather & Smoky",
}
# Words of the families that are not accord names.
FAMILY_WORDS = {"gourmand": "Sweet & Gourmand", "resinous": "Amber & Resins", "mossy": "Woods & Mosses"}
# Old app family names (Refine toggles) -> the 11 families of the new dataset.
OLD_FAMILIES = {
    "Citrus & Fresh": ["Citrus"], "Aquatic": ["Fresh & Aquatic"], "Floral": ["Floral"], "Fruity": ["Fruity"],
    "Gourmand": ["Sweet & Gourmand"], "Amber & Spicy": ["Amber & Resins", "Spicy"], "Woody": ["Woods & Mosses"],
    "Aromatic": ["Aromatic & Green"], "Leather & Smoky": ["Leather & Smoky"],
}
SEASON_WORDS = {"spring": "spring", "summer": "summer", "fall": "fall", "autumn": "fall", "winter": "winter"}
OCCASION_WORDS = {
    "office": "office", "work": "office", "school": "office", "job": "office",
    "everyday": "casual", "every day": "casual", "daily": "casual", "weekend": "casual", "weekends": "casual",
    "casual": "casual", "evening": "evening", "evenings": "evening", "night": "evening", "nights": "evening",
    "date": "evening", "party": "evening", "dinner": "evening", "cozy": "cozy winter", "cosy": "cozy winter",
}
OCCASION_PHRASE = {"office": "for work", "casual": "for every day", "evening": "for the evening", "cozy winter": "for cozy days"}
GENDER_WORDS = {
    "her": "for women", "woman": "for women", "women": "for women", "girlfriend": "for women", "wife": "for women",
    "mother": "for women", "mom": "for women", "sister": "for women", "feminine": "for women",
    "him": "for men", "man": "for men", "men": "for men", "boyfriend": "for men", "husband": "for men",
    "father": "for men", "dad": "for men", "brother": "for men", "masculine": "for men",
    "unisex": "unisex", "anyone": "unisex", "everyone": "unisex",
}
GENDER_LABEL = {"for women": "For her", "for men": "For him", "unisex": "Unisex"}
INTENSITY_LEVELS = ["light", "moderate", "strong"]
INTENSITY_WORDS = {
    "light": 0, "subtle": 0, "soft": 0, "discreet": 0, "delicate": 0, "skin scent": 0, "moderate": 1, "medium": 1,
    "strong": 2, "intense": 2, "powerful": 2, "bold": 2, "loud": 2, "heavy": 2, "projecting": 2,
}
EMOTION_ACCORDS = {
    "confident": ["woody", "leather", "amber", "aromatic"], "elegant": ["floral", "powdery", "iris", "white floral"],
    "calm": ["lavender", "herbal", "aquatic", "soapy"], "joyful": ["citrus", "fruity", "tropical"],
    "seductive": ["amber", "vanilla", "sweet", "animalic"], "energetic": ["citrus", "fresh spicy", "fresh", "green"],
    "cozy": ["vanilla", "warm spicy", "caramel", "sweet"], "mysterious": ["smoky", "oud", "animalic", "patchouli"],
}
BUDGET_OPTIONS = [80, 150, 200, 300]
FIELD_BLANKS = {
    "budgetMax": {"key": "budgetMax", "label": "Budget", "question": "Budget, roughly… ($ per 100 ml)",
                  "options": [{"label": f"≈ ${v}", "value": v, "text": f"around ${v}"} for v in BUDGET_OPTIONS]
                  + [{"label": "No limit", "value": None, "text": "no budget limit"}]},
    "occasion": {"key": "occasion", "label": "Occasion", "question": "Mostly for…",
                 "options": [{"label": o, "value": o, "text": t} for o, t in OCCASION_PHRASE.items()]},
    "seasons": {"key": "seasons", "label": "Season", "question": "Worn in…",
                "options": [{"label": s, "value": s, "text": f"for {s}"} for s in ["spring", "summer", "fall", "winter"]]},
}
STOP = set("""a an the and or of for to i my me we you your it is be are with in on at by from this that these those
something some anything perfume perfumes scent scents fragrance fragrances smell smells smelling want would like
looking need wear wearing really very quite more less just also but not too so as can could should please
recommend show give find suggest new one ones day days time""".split())

# ---------- Data and model, loaded once ----------


def _split_sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()] or [text]


class Engine:
    """Everything that does not depend on the user: loaded and embedded once."""

    def __init__(self, data_path: Path = DATA, model_name: str = MODEL_NAME):
        self.df = pd.read_csv(data_path, encoding="utf-8")
        for col in ["top_list", "middle_list", "base_list"]:
            self.df[col] = self.df[col].str.split("; ")
        self.df["notes"] = [set(t) | set(m) | set(b) for t, m, b in zip(self.df.top_list, self.df.middle_list, self.df.base_list)]
        self.df["id"] = self.df["url"].str.extract(r"-(\d+)\.html$")[0]   # Fragrantica's own number
        self.n = len(self.df)

        self.accords = [c.removeprefix("accord_") for c in self.df.columns if c.startswith("accord_")]
        self.families = [c.removeprefix("family_") for c in self.df.columns if c.startswith("family_")]
        self.family_of = ACCORD_TO_FAMILY   # our grouping, data/01_raw_data_processing.ipynb section 6
        self.notes = sorted({n for s in self.df.notes for n in s}, key=len, reverse=True)
        self.intensity_level = self.df["intensity"].map(INTENSITY_LEVELS.index).to_numpy()

        self.model = SentenceTransformer(model_name)
        sentences, owner = [], []
        for i, text in enumerate(self.df["description"]):
            for s in _split_sentences(text):
                sentences.append(s)
                owner.append(i)
        self.owner = np.array(owner)
        self.E_sent = self._cached(sentences, "sentences")              # (number of sentences, 384)
        self.E_accord = self._cached(self.accords, "accords")             # (64, 384)
        self.season_words = list(SEASON_WORDS)                            # autumn is a 5th word that means fall
        self.E_season = self._cached(self.season_words, "seasons")        # (5, 384)

    def _cached(self, texts: list[str], name: str) -> np.ndarray:
        """Embeddings saved in engine/cache/, so a restart does not recompute them."""
        key = hashlib.md5(("\n".join(texts) + MODEL_NAME).encode()).hexdigest()[:12]
        path = CACHE / f"{name}_{key}.npy"
        if path.exists():
            return np.load(path)
        E = self.model.encode(texts, normalize_embeddings=True, batch_size=64)
        CACHE.mkdir(exist_ok=True)
        np.save(path, E)
        return E

    @lru_cache(maxsize=512)
    def encode(self, text: str) -> np.ndarray:
        return self.model.encode([text], normalize_embeddings=True)[0]

    # ---------- scores per perfume, each from 0 to 1 ----------

    def description_score(self, text: str) -> np.ndarray:
        """Version B: the best similarity among each perfume's description sentences, rescaled."""
        sims = self.E_sent @ self.encode(text)
        best = np.full(self.n, -1.0)
        np.maximum.at(best, self.owner, sims)
        return (best - best.min()) / (best.max() - best.min())

    def accord_score(self, accord: str) -> np.ndarray:
        own = self.df[f"accord_{accord}"].to_numpy()
        family = self.df[f"family_{self.family_of[accord]}"].to_numpy()
        return np.maximum(own, FAMILY_CREDIT * family)

    def note_score(self, note: str) -> np.ndarray:
        return self.df["notes"].map(lambda s: note in s).to_numpy(dtype=float)

    def guess_season(self, text: str) -> tuple[str | None, float]:
        sims = self.E_season @ self.encode(text)
        i = int(sims.argmax())
        return (SEASON_WORDS[self.season_words[i]] if sims[i] >= SEASON_THRESHOLD else None), float(sims[i])

    def similar_accord(self, word: str) -> tuple[str | None, float]:
        sims = self.E_accord @ self.encode(word)
        i = int(sims.argmax())
        return (self.accords[i] if sims[i] >= WORD_THRESHOLD else None), float(sims[i])


_engine: Engine | None = None


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = Engine()
    return _engine


# ---------- Helpers ----------

def _phrase_re(phrase: str) -> re.Pattern:
    return re.compile(rf"(?<![\w-]){re.escape(phrase)}(?![\w-])", re.I)


def _overlaps(span, taken):
    return any(span[0] < t[1] and t[0] < span[1] for t in taken)


def find_budget(text: str) -> dict | None:
    m = BUDGET_RE.search(text)
    if not m:
        return None
    no_limit = not (m.group(1) or m.group(2) or m.group(3))
    level = "strict" if no_limit else "flexible" if FLEX_WORDS.search(m.group(0)) else "around" if SOFT_WORDS.search(m.group(0)) else "strict"
    return {"span": [m.start(), m.end()], "max": None if no_limit else int(m.group(1) or m.group(2) or m.group(3)), "level": level}


def find_intensity(text: str) -> tuple[list[int], list[int]] | None:
    words = "|".join(sorted(INTENSITY_WORDS, key=len, reverse=True))
    m = re.search(rf"(?<![\w-])(?:any strength|({words})(?:\s+(?:to|or)\s+({words}))?)(?![\w-])", text, re.I)
    if not m:
        return None
    a = INTENSITY_WORDS[m.group(1).lower()] if m.group(1) else 0
    b = INTENSITY_WORDS[m.group(2).lower()] if m.group(2) else (a if m.group(1) else 2)
    return [m.start(), m.end()], [min(a, b), max(a, b)]


def budget_membership(price: float, budget: float, tolerance: float) -> float:
    if price <= budget:
        return 1.0
    if tolerance <= 0:
        return 0.0
    top = budget * (1 + tolerance)
    return 0.0 if price >= top else round((top - price) / (top - budget), 2)


def level_fit(level: np.ndarray, lo: int, hi: int) -> np.ndarray:
    d = np.where(level < lo, lo - level, np.where(level > hi, level - hi, 0))
    return np.select([d == 0, d == 1], [1.0, 0.5], 0.0)


def likert_level(n: int) -> int:
    return 0 if n <= 2 else 1 if n == 3 else 2


def _empty_answers() -> dict:
    return {"description": "", "familyPrefs": {}, "notesLiked": [], "notesAvoided": [], "gender": None, "emotions": [],
            "emotionText": "", "occasion": None, "seasons": [], "intensity": None, "longevity": None, "budgetMax": None,
            "hasReference": None, "referencePerfume": "", "avoid": "", "clarifications": {}}


# ---------- POST /interpret ----------

def interpret(text: str, answers: dict | None = None, removed: list[str] | None = None) -> dict:
    eng = get_engine()
    answers = {**_empty_answers(), **(answers or {})}
    removed = removed or []
    chips, taken = [], []
    word = lambda s: text[s[0]:s[1]]

    # 1. Budget first, so "no budget limit" is not read as a negation.
    b = find_budget(text)
    if b:
        taken.append(b["span"])
        v = None if b["max"] is None else answers["budgetMax"] or b["max"]
        chips.append({"id": "budget", "type": "budget", "soft": b["level"] != "strict", "tolerance": TOLERANCE[b["level"]],
                      "label": "No limit" if v is None else f"{BUDGET_PHRASE[b['level']]} ${v} / 100 ml ({b['level']})",
                      "value": "none" if v is None else v, "score": None, "source": "rule", "span": b["span"], "word": word(b["span"])})

    # Everything that can be named: accords, aliases, notes, family words (longest first).
    lexicon = sorted([(a, "accord", a) for a in eng.accords] + [(w, "accord", a) for w, a in ALIASES.items()]
                     + [(n, "note", n) for n in eng.notes if len(n) >= 3 and n not in eng.accords and n not in ALIASES]
                     + [(w, "family", f) for w, f in FAMILY_WORDS.items()], key=lambda e: len(e[0]), reverse=True)

    # 2. Negations: "not too sweet", "no oud", "without vanilla" -> avoid.
    for m in NEGATION.finditer(text):
        after = text[m.end():]
        hit = next((e for e in lexicon if re.match(rf"{re.escape(e[0])}(?![\w-])", after, re.I)), None)
        if not hit:
            continue
        span = [m.start(), m.end() + len(hit[0])]
        if _overlaps(span, taken):
            continue
        taken.append(span)
        chips.append({"id": f"avoid:{hit[2]}", "type": "avoid", "label": f"No {hit[2]}", "value": hit[2],
                      "score": None, "source": "rule", "span": span, "word": word(span)})

    # 3. Accords, notes and family words written in the text.
    seen: dict[str, int] = {}
    found = []
    for phrase, kind, target in lexicon:
        for m in _phrase_re(phrase).finditer(text):
            span = [m.start(), m.end()]
            if not _overlaps(span, taken):
                taken.append(span)
                found.append((span, kind, target, None, "rule"))   # written name or everyday word: a rule, no similarity

    # 4. Other words close in meaning to an accord name (SBERT): "lemony", "woodsy".
    for m in re.finditer(r"[A-Za-z][A-Za-z-]{3,}", text):
        span = [m.start(), m.end()]
        w = m.group(0).lower()
        if w in STOP or w.endswith("ly") or _overlaps(span, taken) or w in SEASON_WORDS or w in OCCASION_WORDS or w in GENDER_WORDS or w in INTENSITY_WORDS:
            continue
        accord, sim = eng.similar_accord(w)
        if accord:
            taken.append(span)
            found.append((span, "accord", accord, round(sim, 2), "embedding"))

    for span, kind, target, score, source in sorted(found):
        n = seen[target] = seen.get(target, 0) + 1
        importance = "nice" if NICE_BEFORE.search(text[:span[0]]) else "must"
        chip_type = "accord" if kind in ("accord", "family") else "note"
        label = f"{target} ({eng.family_of[target]})" if kind == "accord" else target
        chips.append({"id": f"{kind}:{target}" + (f":{n}" if n > 1 else ""), "type": chip_type, "label": label,
                      "value": target, "score": score, "source": source, "span": span, "word": word(span),
                      "importance": importance, **({"family": True} if kind == "family" else {})})

    # 5. Rules: season, occasion, gift, gender, strength.
    for phrase, value in sorted(SEASON_WORDS.items(), key=lambda kv: -len(kv[0])):
        for m in _phrase_re(phrase).finditer(text):
            span = [m.start(), m.end()]
            if not _overlaps(span, taken):
                taken.append(span)
                chips.append({"id": f"season:{value}", "type": "season", "label": value, "value": value,
                              "score": None, "source": "rule", "span": span, "word": word(span)})
    for phrase, value in sorted(OCCASION_WORDS.items(), key=lambda kv: -len(kv[0])):
        for m in _phrase_re(phrase).finditer(text):
            span = [m.start(), m.end()]
            if not _overlaps(span, taken):
                taken.append(span)
                v = answers["occasion"] or value
                chips.append({"id": f"occasion:{v}", "type": "occasion", "label": v, "value": v,
                              "score": None, "source": "rule", "span": span, "word": word(span)})
    for phrase in ("gift", "present"):
        for m in _phrase_re(phrase).finditer(text):
            span = [m.start(), m.end()]
            if not _overlaps(span, taken):
                taken.append(span)
                chips.append({"id": "gift", "type": "audience", "label": "As a gift", "value": "gift",
                              "score": None, "source": "rule", "span": span, "word": word(span)})
    for phrase, value in GENDER_WORDS.items():
        for m in _phrase_re(phrase).finditer(text):
            span = [m.start(), m.end()]
            if not _overlaps(span, taken):
                taken.append(span)
                chips.append({"id": f"gender:{value}", "type": "audience", "label": GENDER_LABEL[value], "value": value,
                              "score": None, "source": "rule", "span": span, "word": word(span)})
    strength = find_intensity(text)
    if strength and not _overlaps(strength[0], taken):
        span, (lo, hi) = strength
        taken.append(span)
        label = "any strength" if (lo, hi) == (0, 2) else INTENSITY_LEVELS[lo] if lo == hi else f"{INTENSITY_LEVELS[lo]} to {INTENSITY_LEVELS[hi]}"
        chips.append({"id": "intensity", "type": "intensity", "label": label, "value": f"{lo}-{hi}",
                      "score": None, "source": "rule", "span": span, "word": word(span)})

    # 6. No season word: the model may still recognise one ("snow outside" -> winter). Shown as a guess.
    if len(text.split()) >= 3 and not any(c["type"] == "season" for c in chips):
        season, sim = eng.guess_season(text)
        if season:
            chips.append({"id": f"season:{season}", "type": "season", "label": f"{season} (guess)", "value": season,
                          "score": round(sim, 2), "source": "embedding", "span": None, "word": None})

    chips.sort(key=lambda c: c["span"][0] if c["span"] else 10**6)
    kept = [c for c in chips if c["id"] not in removed]

    blanks = []
    if len(text.strip()) >= 12:
        has = lambda t: any(c["type"] == t for c in kept)
        if answers["budgetMax"] is None and not has("budget") and "budgetMax" not in answers["clarifications"]:
            blanks.append({"id": "field:budgetMax", "span": None, "word": None, **FIELD_BLANKS["budgetMax"]})
        if not answers["occasion"] and not has("occasion"):
            blanks.append({"id": "field:occasion", "span": None, "word": None, **FIELD_BLANKS["occasion"]})
        if not answers["seasons"] and not has("season"):
            blanks.append({"id": "field:seasons", "span": None, "word": None, **FIELD_BLANKS["seasons"]})

    return {"reading": build_reading(kept, answers) if len(text.strip()) >= 8 else None,
            "openQuestion": None, "chips": chips, "blanks": blanks}


# ---------- What the search asks for, merged from the text and the questionnaire ----------

def profile(kept: list[dict], a: dict) -> dict:
    eng = get_engine()
    values = lambda t: [c["value"] for c in kept if c["type"] == t]
    accords = {c["value"]: c.get("importance", "must") for c in kept if c["type"] == "accord" and not c.get("family")}
    families: dict[str, str] = {}
    for c in kept:
        if c.get("family"):
            families[c["value"]] = c.get("importance", "must")
    for name, imp in (a.get("familyPrefs") or {}).items():
        for f in OLD_FAMILIES.get(name, [name]):
            if f in eng.families:
                families[f] = imp
    notes = {c["value"]: c.get("importance", "must") for c in kept if c["type"] == "note"}
    for n in a.get("notesLiked") or []:
        notes.setdefault(n, "must")
    audience = values("audience")
    budget_chip = next((c for c in kept if c["type"] == "budget"), None)
    intensity = None
    if a.get("intensity"):
        lv = likert_level(a["intensity"])
        intensity = (lv, lv)
    elif values("intensity"):
        lo, hi = map(int, values("intensity")[0].split("-"))
        intensity = (lo, hi)
    budget = a.get("budgetMax")
    if budget is None and budget_chip and isinstance(budget_chip["value"], (int, float)):
        budget = budget_chip["value"]
    return {
        "accords": accords, "notes": notes, "families": families,
        "avoid": set(values("avoid")) | set(a.get("notesAvoided") or []),
        "seasons": list(a.get("seasons") or []) or list(dict.fromkeys(values("season"))),
        "occasion": a.get("occasion") or (values("occasion") or [None])[0],
        "gender": a.get("gender") or next((v for v in audience if v != "gift"), None),
        "gift": "gift" in audience,
        "intensity": intensity,
        "emotions": list(a.get("emotions") or []),
        "budget": budget,
        "tolerance": 0.0 if a.get("budgetMax") is not None else (budget_chip or {}).get("tolerance", 0.0),
    }


def build_reading(kept: list[dict], a: dict) -> str:
    p = profile(kept, a)
    adj = list(dict.fromkeys(
        ([("any strength" if p["intensity"] == (0, 2) else INTENSITY_LEVELS[p["intensity"][0]])] if p["intensity"] else [])
        + list(p["accords"]) + [f.lower() for f in p["families"]]))[:4]
    who = {"for women": "for her", "for men": "for him", "unisex": "unisex"}.get(p["gender"])
    rest = " ".join(x for x in [", ".join(adj) or None, "gift scent" if p["gift"] else "scent", who] if x)
    notes = list(p["notes"])[:3]
    parts = [("an" if rest[:1].lower() in "aeiou" else "a") + f" {rest}" + (f" with {' and '.join(notes)}" if notes else "")]
    if p["seasons"]:
        parts.append(f"for {' and '.join(p['seasons'])}")
    if p["occasion"]:
        parts.append(OCCASION_PHRASE.get(p["occasion"], f"for {p['occasion']}"))
    if p["budget"] is not None:
        parts.append(f"{'flexibly around' if p['tolerance'] >= 0.5 else 'around' if p['tolerance'] > 0 else 'under'} ${p['budget']:g}")
    parts += [f"no {x}" for x in p["avoid"]]
    return ", ".join(parts)


def _text_without(text: str, spans: list[list[int]]) -> str:
    """The description to embed, without negated parts ("not too sweet" would pull sweet perfumes up)."""
    out = text
    for s, e in sorted(spans, reverse=True):
        out = out[:s] + " " + out[e:]
    return re.sub(r"\s+", " ", out).strip()


# ---------- POST /recommend ----------

def score_all(answers: dict, kept: list[dict]) -> tuple[pd.DataFrame, dict]:
    """Every perfume with its signals, final score and filters. Used by recommend() and the notebooks."""
    eng = get_engine()
    a = {**_empty_answers(), **answers}
    p = profile(kept, a)
    df = eng.df
    signals: dict[str, np.ndarray] = {}

    text = _text_without(a["description"], [c["span"] for c in kept if c["type"] in ("avoid", "budget") and c["span"]])
    if len(text.split()) >= 2:
        signals["description"] = eng.description_score(text)

    parts, weights = [], []
    for accord, imp in p["accords"].items():
        if accord in eng.accords:
            parts.append(eng.accord_score(accord))
            weights.append(NICE_WEIGHT if imp == "nice" else 1.0)
    for note, imp in p["notes"].items():
        parts.append(eng.note_score(note))
        weights.append(NICE_WEIGHT if imp == "nice" else 1.0)
    for family, imp in p["families"].items():
        parts.append(df[f"family_{family}"].to_numpy() * (NICE_FAMILY if imp == "nice" else 1.0))
        weights.append(1.0)
    if parts:
        signals["family"] = np.average(np.vstack(parts), axis=0, weights=weights)

    if p["seasons"]:
        signals["season"] = df[[f"votes_{s}" for s in p["seasons"]]].mean(axis=1).to_numpy()
    occasion_votes = {"office": ["votes_day"], "casual": ["votes_day"], "evening": ["votes_night"],
                      "cozy winter": ["votes_winter", "votes_night"]}
    if p["occasion"] in occasion_votes:
        signals["occasion"] = df[occasion_votes[p["occasion"]]].mean(axis=1).to_numpy()
    if p["intensity"]:
        signals["intensity"] = level_fit(eng.intensity_level, *p["intensity"])
    if p["emotions"]:
        per = [df[[f"accord_{x}" for x in EMOTION_ACCORDS.get(e, []) if x in eng.accords]].max(axis=1).to_numpy()
               for e in p["emotions"] if e in EMOTION_ACCORDS]
        if per:
            signals["emotion"] = np.mean(per, axis=0)

    total = sum(WEIGHTS[k] for k in signals)
    score = sum(WEIGHTS[k] * v for k, v in signals.items()) / total if signals else np.zeros(eng.n)

    # Filters and penalties.
    price = df["price_per_100ml_usd"].fillna(df["price_tier"].map(TIER_PRICE)).to_numpy()
    budget_fit = np.ones(eng.n)
    if p["budget"] is not None:
        budget_fit = np.array([budget_membership(x, p["budget"], p["tolerance"]) for x in price])
    keep = budget_fit > 0
    avoided = np.zeros(eng.n, dtype=bool)
    for x in p["avoid"]:
        if x in eng.accords:
            avoided |= df[f"accord_{x}"].to_numpy() >= AVOID_STRENGTH
        else:
            avoided |= eng.note_score(x).astype(bool)
        avoided |= df["name"].str.contains(rf"\b{re.escape(x)}\b", case=False, regex=True).to_numpy()   # "Amber Oud…"
    if (keep & ~avoided).sum() >= 3:   # if avoiding leaves fewer than 3, it becomes a penalty instead
        keep &= ~avoided
    else:
        score = np.where(avoided, score * 0.5, score)
    score = score * (FLOOR + (1 - FLOOR) * budget_fit)
    if p["gender"] in ("for women", "for men"):
        other = (df["gender"] != p["gender"]) & (df["gender"] != "unisex")
        score = np.where(other, score * GENDER_PENALTY, score)

    table = pd.DataFrame({"score": score, "keep": keep, "budget_fit": budget_fit, "price": price,
                          **{f"s_{k}": v for k, v in signals.items()}})
    return table, p


def explain(i: int, p: dict, matched: list[str], signals: dict) -> str:
    x = get_engine().df.loc[i]
    top_accords = [a for a in sorted(get_engine().accords, key=lambda a: -x[f"accord_{a}"])[:3]]
    family = x["main_family"].lower()
    first = (f"Matches your wish for {' and '.join(matched[:2])}: a {family} scent" if matched
             else f"A {family} scent close to your description")
    notes = list(dict.fromkeys([m for m in matched if m in x["notes"]] + x["top_list"] + x["middle_list"] + x["base_list"]))[:3]
    text = f"{first} with {', '.join(top_accords)} accords. Notes of {', '.join(notes[:-1])} and {notes[-1]}."
    if "season" in signals and signals["season"] >= 0.7:
        text += f" Loved in {' and '.join(p['seasons'])}."
    if "occasion" in signals and signals["occasion"] >= 0.7:
        text += f" Worn {OCCASION_PHRASE.get(p['occasion'], 'for ' + str(p['occasion']))}."
    if p["avoid"]:
        text += f" No strong {' or '.join(p['avoid'])}."
    return text[0].upper() + text[1:]


def recommend(answers: dict, chips: dict | None = None, n: int = 3) -> dict:
    eng = get_engine()
    a = {**_empty_answers(), **answers}
    chips = chips or {}
    kept = chips.get("kept")
    if kept is None:   # no chips sent: read the text ourselves
        removed = chips.get("removed", [])
        kept = [c for c in interpret(a["description"], a, removed)["chips"] if c["id"] not in removed]
    table, p = score_all(a, kept)
    signal_cols = [c for c in table.columns if c.startswith("s_")]
    best = table[table["keep"]].sort_values("score", ascending=False).head(n)

    results = []
    for i, row in best.iterrows():
        x = eng.df.loc[i]
        signals = {c[2:]: float(row[c]) for c in signal_cols}
        matched = [acc for acc in p["accords"] if acc in eng.accords and x[f"accord_{acc}"] > 0] + [nt for nt in p["notes"] if nt in x["notes"]]
        # A category the user did not ask about is left out of the score, so it is None here
        # (the app shows "not asked"), not a made-up 0.5.
        breakdown = {k: round(signals[k], 2) if k in signals else None
                     for k in ["description", "family", "emotion", "occasion", "season", "intensity"]}
        results.append({
            "id": x["id"], "name": x["name"], "brand": x["brand"], "family": x["main_family"],
            "price": None if pd.isna(x["price_per_100ml_usd"]) else round(float(x["price_per_100ml_usd"]), 2),
            "priceTier": x["price_tier"], "budgetFit": round(float(row["budget_fit"]), 2),
            "score": round(float(row["score"]), 2), "breakdown": breakdown, "matched": matched[:5],
            "explanation": explain(i, p, matched, signals),
        })
    blanks = []
    if p["budget"] is None and not any(c["type"] == "budget" for c in kept) and "budgetMax" not in a["clarifications"]:
        blanks.append({"id": "field:budgetMax", "span": None, "word": None, **FIELD_BLANKS["budgetMax"]})
    if not p["occasion"]:
        blanks.append({"id": "field:occasion", "span": None, "word": None, **FIELD_BLANKS["occasion"]})
    if not p["seasons"]:
        blanks.append({"id": "field:seasons", "span": None, "word": None, **FIELD_BLANKS["seasons"]})
    return {"profileSummary": f"Searched for: {build_reading(kept, a)}.", "results": results,
            "blanks": blanks, "catalogueSize": eng.n,
            "relaxations": relaxations(a, kept, p, len(results)) if len(results) < n else []}


def relaxations(a: dict, kept: list[dict], p: dict, shown: int) -> list[dict]:
    """When fewer than 3 perfumes pass the filters: which limit to loosen, and how many would then fit.

    Only the budget can cut the list below 3 (an avoided note becomes a penalty instead, see score_all).
    Each option is checked by re-running the scoring with the looser budget, and kept only if it adds perfumes.
    `field` and `value` use the app's Refine format, so the app applies an option like a Refine change.
    """
    if p["budget"] is None:
        return []
    budget = p["budget"]
    original = next((c for c in kept if c["type"] == "budget"), {"id": "budget", "type": "budget", "span": None})
    others = [c for c in kept if c["type"] != "budget"]
    loose = {**a, "budgetMax": None}

    def fits(level: str | None) -> int:
        # Same budget chip (its span keeps the price words out of the description), looser tolerance.
        chip = [] if level is None else [{**original, "value": budget, "tolerance": TOLERANCE[level]}]
        table, _ = score_all(loose, others + chip)
        return int(table["keep"].sum())

    options = []
    for level in ("around", "flexible"):
        if TOLERANCE[level] > p["tolerance"]:
            found = fits(level)
            if found > shown:
                options.append({"field": "budgetMax", "value": {"max": budget, "level": level},
                                "label": f"Make the budget {'soft' if level == 'around' else 'flexible'} "
                                         f"(up to ${round(budget * (1 + TOLERANCE[level])):g})", "found": found})
                break   # the first level that helps is enough. Looser than that is "remove"
    options.append({"field": "budgetMax", "value": None, "label": "Remove the budget limit", "found": fits(None)})
    return options
