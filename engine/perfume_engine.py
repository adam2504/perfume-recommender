"""Perfume recommendation engine: the Python version of the contract in docs/api-contract.md.

Two public functions, wrapped later by the API:
    interpret(text, answers, removed)  -> what the engine understood (chips) and still needs (blanks)
    recommend(answers, chips)          -> the top 3 perfumes, with a score breakdown and an explanation

How a request is scored (see engine/notebooks/02 to 04 for the experiments behind each choice,
and docs/method.md for why SBERT and cosine similarity):
1. Understand: rules for numbers and fixed phrases (budget, gender, negation, strength words),
   exact names for accords and notes, and the SBERT model for what is not written literally
   (close words such as "lemony" -> citrus, and the season of an indirect sentence).
   The free-text answers of the questionnaire are read too: the feeling ("I want to feel sure of
   myself" -> confident), the things to avoid ("too sweet, vanilla"), and a perfume the user loves.
2. Filter: strict budget, accords or notes the user does not want, and the reference perfume itself.
3. Score each perfume from 0 to 1 per signal: description (version B: best sentence of the
   description), scent (accords, notes, families, closeness to the reference perfume), season,
   occasion, intensity, emotion.
4. Combine: weighted mean over the signals the request actually asks for.
5. Explain: a sentence built from the scores (no LLM), and the description sentence that matched.

Glossary
- Embedding: a list of 384 numbers that SBERT gives a text. Texts with close meanings get close lists.
- Cosine similarity: how much two embeddings point the same way, from -1 to 1 (1 = same meaning).
  The embeddings are normalised (length 1), so the cosine is just their dot product (`@`).
"""
from __future__ import annotations

import difflib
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
AVOID_PENALTY = 0.5       # an avoided scent that could not be removed (fewer than 3 left) halves the score
UNDERSTOOD_COSINE = 0.45 # with no reading at all, a sentence this far from every description is not about perfume
EMOTION_THRESHOLD = 0.33  # the feeling text must be at least this close to an emotion sentence (see EMOTION_PROTOTYPES)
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
# One sentence per emotion, embedded once. The user's feeling text ("I want to feel sure of myself")
# is compared with these sentences rather than with the bare words: a sentence carries more meaning
# than one word, and gave the right emotion on 8 of 8 test phrases against 3 of 8 for the bare words
# (engine/notebooks/05_classic_embeddings.ipynb, section 5).
EMOTION_PROTOTYPES = {
    "confident": "I feel confident, bold and sure of myself", "elegant": "I feel elegant, refined and classy",
    "calm": "I feel calm, relaxed and peaceful", "joyful": "I feel joyful, happy and cheerful",
    "seductive": "I feel seductive, sensual and attractive", "energetic": "I feel energetic, lively and awake",
    "cozy": "I feel cozy, warm and comforted at home", "mysterious": "I feel mysterious, dark and intriguing",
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

        # Accord profile of each perfume: one row of 64 strengths, scaled to length 1, so the cosine
        # similarity of two perfumes is the dot product of their rows (used for "a perfume I love").
        A = self.df[[f"accord_{a}" for a in self.accords]].to_numpy(dtype=float)
        self.accord_profile = A / np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-9)

        # Embeddings computed once, then read from engine/cache/.
        self.model = SentenceTransformer(model_name)
        sentences, owner = [], []
        for i, text in enumerate(self.df["description"]):
            for s in _split_sentences(text):
                sentences.append(s)
                owner.append(i)
        self.sentences = sentences                                         # kept to quote the matching one
        self.owner = np.array(owner)                                       # owner[k] = perfume of sentence k
        self.E_sent = self._cached(sentences, "sentences")              # (number of sentences, 384)
        self.E_accord = self._cached(self.accords, "accords")             # (64, 384)
        self.season_words = list(SEASON_WORDS)                            # autumn is a 5th word that means fall
        self.E_season = self._cached(self.season_words, "seasons")        # (5, 384)
        self.emotions = list(EMOTION_PROTOTYPES)
        self.E_emotion = self._cached(list(EMOTION_PROTOTYPES.values()), "emotions")   # (8, 384)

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
        """Embedding of the user's text (384 numbers, length 1). Kept for the last 512 texts, since the
        app sends the same sentence again on each change of the questionnaire."""
        return self.model.encode([text], normalize_embeddings=True)[0]

    # ---------- scores per perfume, each from 0 to 1 ----------

    def description_match(self, text: str) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Version B, with its evidence. For each perfume: the rescaled score, the raw cosine of its
        best description sentence, and the index of that sentence (to quote it on the card)."""
        sims = self.E_sent @ self.encode(text)        # cosine with every description sentence, (1775,)
        best = np.full(self.n, -1.0)
        np.maximum.at(best, self.owner, sims)          # best[i] = max cosine among perfume i's sentences
        # Index of the sentence that gave best[i]: sort by (perfume, cosine) and keep each perfume's last.
        order = np.lexsort((sims, self.owner))
        last = np.r_[self.owner[order][1:] != self.owner[order][:-1], True]
        best_idx = np.empty(self.n, dtype=int)
        best_idx[self.owner[order][last]] = order[last]
        # Rescaled to 0..1 over the 255 perfumes: raw cosines sit in a narrow band (about 0.1 to 0.7),
        # which would make this signal count less than the others in the weighted mean.
        return (best - best.min()) / (best.max() - best.min()), best, best_idx

    def description_score(self, text: str) -> np.ndarray:
        """Version B: the best similarity among each perfume's description sentences, rescaled."""
        return self.description_match(text)[0]

    def accord_score(self, accord: str) -> np.ndarray:
        """Strength of the accord in each perfume (0 to 1), with partial credit (0.6) from its family:
        asking for "cedar-like woody" also rewards a woody perfume whose main accord is another wood."""
        own = self.df[f"accord_{accord}"].to_numpy()
        family = self.df[f"family_{self.family_of[accord]}"].to_numpy()
        return np.maximum(own, FAMILY_CREDIT * family)

    def note_score(self, note: str) -> np.ndarray:
        """1 if the note is in the perfume's pyramid (top, heart or base), else 0. Notes have no strength."""
        return self.df["notes"].map(lambda s: note in s).to_numpy(dtype=float)

    def guess_season(self, text: str) -> tuple[str | None, float]:
        """The season word closest to the whole sentence, if its cosine reaches SEASON_THRESHOLD
        (notebook 03, and notebook 05 for the GloVe comparison)."""
        sims = self.E_season @ self.encode(text)
        i = int(sims.argmax())
        return (SEASON_WORDS[self.season_words[i]] if sims[i] >= SEASON_THRESHOLD else None), float(sims[i])

    def similar_accord(self, word: str) -> tuple[str | None, float]:
        """The accord name closest to one word ("lemony" -> citrus), if its cosine reaches WORD_THRESHOLD."""
        sims = self.E_accord @ self.encode(word)
        i = int(sims.argmax())
        return (self.accords[i] if sims[i] >= WORD_THRESHOLD else None), float(sims[i])

    def closest_emotion(self, text: str) -> tuple[str | None, float]:
        """The emotion whose sentence is closest to the user's feeling text, if close enough."""
        sims = self.E_emotion @ self.encode(text)
        i = int(sims.argmax())
        return (self.emotions[i] if sims[i] >= EMOTION_THRESHOLD else None), float(sims[i])

    def find_perfume(self, name: str) -> int | None:
        """Row of a perfume named by the user ("Sauvage", "dior sauvage"), or None if not in the dataset.
        Exact name first, then the name inside "brand name", then a close spelling (difflib, 0.85)."""
        q = re.sub(r"\s+", " ", name.lower()).strip()
        if len(q) < 3:
            return None
        names = self.df["name"].str.lower()
        full = (self.df["brand"].str.lower() + " " + names)
        for hits in (names == q, full == q, full.str.contains(re.escape(q), regex=True)):
            if hits.any():
                return int(np.flatnonzero(hits.to_numpy())[0])
        close = difflib.get_close_matches(q, list(names) + list(full), n=1, cutoff=0.85)
        if not close:
            return None
        hits = (names == close[0]) | (full == close[0])
        return int(np.flatnonzero(hits.to_numpy())[0])

    def reference_score(self, i: int) -> np.ndarray:
        """Cosine similarity between perfume i's accord profile and every perfume's (0 to 1)."""
        return np.clip(self.accord_profile @ self.accord_profile[i], 0, 1)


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
    """A price in the text and how strict it is: "under $100" strict, "around 150" around,
    "roughly 150, can stretch" the loosest level, "no budget limit" no limit."""
    m = BUDGET_RE.search(text)
    if not m:
        return None
    no_limit = not (m.group(1) or m.group(2) or m.group(3))
    level = "strict" if no_limit else "flexible" if FLEX_WORDS.search(m.group(0)) else "around" if SOFT_WORDS.search(m.group(0)) else "strict"
    return {"span": [m.start(), m.end()], "max": None if no_limit else int(m.group(1) or m.group(2) or m.group(3)), "level": level}


def find_intensity(text: str) -> tuple[list[int], list[int]] | None:
    """A strength word or range ("subtle", "light to moderate", "any strength") as levels 0 to 2."""
    words = "|".join(sorted(INTENSITY_WORDS, key=len, reverse=True))
    m = re.search(rf"(?<![\w-])(?:any strength|({words})(?:\s+(?:to|or)\s+({words}))?)(?![\w-])", text, re.I)
    if not m:
        return None
    a = INTENSITY_WORDS[m.group(1).lower()] if m.group(1) else 0
    b = INTENSITY_WORDS[m.group(2).lower()] if m.group(2) else (a if m.group(1) else 2)
    return [m.start(), m.end()], [min(a, b), max(a, b)]


def budget_membership(price: float, budget: float, tolerance: float) -> float:
    """How well a price fits the budget, from 1 (under it) down to 0 at budget * (1 + tolerance),
    in a straight line. Strict budget: 1 or 0. Same rule as web/src/lib/fuzzy.ts."""
    if price <= budget:
        return 1.0
    if tolerance <= 0:
        return 0.0
    top = budget * (1 + tolerance)
    return 0.0 if price >= top else round((top - price) / (top - budget), 2)


def level_fit(level: np.ndarray, lo: int, hi: int) -> np.ndarray:
    """1 if a perfume's strength level is in the asked range, 0.5 if one level away, 0 otherwise."""
    d = np.where(level < lo, lo - level, np.where(level > hi, level - hi, 0))
    return np.select([d == 0, d == 1], [1.0, 0.5], 0.0)


def likert_level(n: int) -> int:
    """Questionnaire strength 1-5 to a level: 1-2 light, 3 moderate, 4-5 strong."""
    return 0 if n <= 2 else 1 if n == 3 else 2


def _empty_answers() -> dict:
    return {"description": "", "familyPrefs": {}, "notesLiked": [], "notesAvoided": [], "gender": None, "emotions": [],
            "emotionText": "", "occasion": None, "seasons": [], "intensity": None, "longevity": None, "budgetMax": None,
            "hasReference": None, "referencePerfume": "", "avoid": "", "clarifications": {}}


@lru_cache(maxsize=1)
def _lexicon() -> list[tuple[str, str, str]]:
    """Everything that can be named, as (phrase, kind, target), longest phrase first so "white floral"
    wins over "floral": accord names, everyday words for them, note names, family words."""
    eng = get_engine()
    return sorted([(a, "accord", a) for a in eng.accords] + [(w, "accord", a) for w, a in ALIASES.items()]
                  + [(n, "note", n) for n in eng.notes if len(n) >= 3 and n not in eng.accords and n not in ALIASES]
                  + [(w, "family", f) for w, f in FAMILY_WORDS.items()], key=lambda e: len(e[0]), reverse=True)


def read_avoid_text(text: str) -> set[str]:
    """The questionnaire's "Anything you want to avoid?" answer ("too sweet, vanilla", "nothing
    smoky") -> the accords and notes to avoid. No negation is needed: every scent named here is
    unwanted. Same two steps as the description: names from the lexicon, then SBERT for other words."""
    if not text or not text.strip():
        return set()
    eng = get_engine()
    found, taken = set(), []
    for phrase, kind, target in _lexicon():
        for m in _phrase_re(phrase).finditer(text):
            span = [m.start(), m.end()]
            if kind != "family" and not _overlaps(span, taken):
                taken.append(span)
                found.add(target)
    for m in re.finditer(r"[A-Za-z][A-Za-z-]{3,}", text):
        if m.group(0).lower() in STOP or _overlaps([m.start(), m.end()], taken):
            continue
        accord, _ = eng.similar_accord(m.group(0).lower())   # "sugary" is an alias, "candied" is found here
        if accord:
            found.add(accord)
    return found


def is_removed(chip_id: str, removed: list[str]) -> bool:
    """A reading switched off by the user. Removing a reading also removes its repeats:
    "season:spring" switches off "season:spring:2" too, so the same meaning can't come back."""
    return chip_id in removed or re.sub(r":\d+$", "", chip_id) in removed


# ---------- POST /interpret ----------

def interpret(text: str, answers: dict | None = None, removed: list[str] | None = None) -> dict:
    """Read the user's sentence into chips: one chip per thing understood, tied to the words (span).

    Steps, in this order because a word can only be used once (`taken` holds the used spans):
    1 budget, 2 negations, 3 written scent words, 4 scent words found by meaning (SBERT),
    5 rules for season, occasion, gift, gender and strength, 6 a season guessed from the whole sentence.
    Then the chips the user removed are dropped, and the open questions (blanks) are listed.
    """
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

    lexicon = _lexicon()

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
    # Unique ids (contract v4.6): a reading found twice gets ":2", ":3" in text order ("for spring, for
    # spring" -> season:spring, season:spring:2). Accords are already numbered in step 3.
    count: dict[str, int] = {}
    for c in chips:
        count[c["id"]] = count.get(c["id"], 0) + 1
        if count[c["id"]] > 1:
            c["id"] = f"{c['id']}:{count[c['id']]}"
    kept = [c for c in chips if not is_removed(c["id"], removed)]

    # Open questions: what the search would gain from knowing (budget, occasion, season), asked only
    # once the sentence is long enough to be a real description.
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
    """What the search asks for: the chips kept from the sentence merged with the questionnaire.

    When both give a value, the questionnaire wins (the user chose it on purpose). Used by the
    scoring (score_all) and by the one-line summary (build_reading).
    """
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
    # Strength as a range of levels (0 light, 1 moderate, 2 strong): the questionnaire's 1-5 scale
    # gives one level, the sentence can give a range ("light to moderate").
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

    # Free-text answers of the questionnaire (requirement 1 of the brief: free text is analysed too).
    # Feeling in the user's words -> the closest emotion, added to the ticked ones.
    emotions = list(a.get("emotions") or [])
    felt = None
    if (a.get("emotionText") or "").strip():
        felt, _ = eng.closest_emotion(a["emotionText"])
        if felt and felt not in emotions:
            emotions.append(felt)
    # A perfume the user loves: used only if it is in our 255 (otherwise nothing to compare with).
    reference = None
    if a.get("hasReference") is not False and (a.get("referencePerfume") or "").strip():
        reference = eng.find_perfume(a["referencePerfume"])
    return {
        "accords": accords, "notes": notes, "families": families,
        "avoid": set(values("avoid")) | set(a.get("notesAvoided") or []) | read_avoid_text(a.get("avoid") or ""),
        # The user's own words for each scent to avoid ("not too sweet"), so the summary and the cards
        # quote them instead of a rewording ("no sweet"). Questionnaire answers have no words: "no x".
        "avoid_words": {c["value"]: avoid_phrase(c) for c in kept if c["type"] == "avoid"},
        "seasons": list(a.get("seasons") or []) or list(dict.fromkeys(values("season"))),
        "occasion": a.get("occasion") or (values("occasion") or [None])[0],
        "gender": a.get("gender") or next((v for v in audience if v != "gift"), None),
        "gift": "gift" in audience,
        "intensity": intensity,
        "emotions": emotions,
        "felt": felt,
        "reference": reference,
        "budget": budget,
        "tolerance": 0.0 if a.get("budgetMax") is not None else (budget_chip or {}).get("tolerance", 0.0),
    }


def avoid_phrase(chip: dict) -> str:
    """How the summary says an avoided scent. The user's words when they read well on their own
    ("not too sweet", "without vanilla", "nothing smoky"), else "no x" ("I hate vanilla" -> "no vanilla",
    since "hate vanilla" alone would read oddly in "Searched for: a scent, hate vanilla")."""
    w = re.sub(r"\s+", " ", (chip.get("word") or "").strip()).lower()
    return w if re.match(r"(not|no|without|nothing|never)\b", w) else f"no {chip['value']}"


def build_reading(kept: list[dict], a: dict) -> str:
    """The profile in one line ("a fresh, citrus scent for summer, under $100, no oud"), shown to the user."""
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
    if p["emotions"]:
        parts.append(f"feeling {' and '.join(p['emotions'])}")
    if p["reference"] is not None:
        parts.append(f"like {get_engine().df.loc[p['reference'], 'name']}")
    parts += [p["avoid_words"].get(x, f"no {x}") for x in sorted(p["avoid"])]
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

    # Signal 1, description: the sentence (without "not too sweet" and the price words) against every
    # description sentence. The best sentence of each perfume is kept as evidence for its card.
    text = _text_without(a["description"], [c["span"] for c in kept if c["type"] in ("avoid", "budget") and c["span"]])
    evidence_cos = np.full(eng.n, np.nan)
    evidence_idx = np.full(eng.n, -1)
    if len(text.split()) >= 2:
        signals["description"], evidence_cos, evidence_idx = eng.description_match(text)

    # Signal 2, scent ("family" in the breakdown): one part per accord, note or family asked for,
    # averaged. "Ideally vanilla" counts half. A perfume the user loves adds one part: how close
    # each perfume's accord profile is to it (cosine similarity of the two rows of 64 strengths).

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
    if p["reference"] is not None:
        parts.append(eng.reference_score(p["reference"]))
        weights.append(1.0)
    if parts:
        signals["family"] = np.average(np.vstack(parts), axis=0, weights=weights)

    # Signal 3, season: Fragrantica users vote for the seasons a perfume suits. votes_summer is the
    # share of those votes, from 0 to 1. Several seasons asked: their mean.
    if p["seasons"]:
        signals["season"] = df[[f"votes_{s}" for s in p["seasons"]]].mean(axis=1).to_numpy()
    # Signal 4, occasion: the dataset has no occasion column, only day and night votes. So an occasion
    # is scored with the votes that fit it: office and every day -> day votes, evening -> night votes,
    # cozy winter -> the mean of winter and night votes. A rule we chose, written here so it can be argued.
    occasion_votes = {"office": ["votes_day"], "casual": ["votes_day"], "evening": ["votes_night"],
                      "cozy winter": ["votes_winter", "votes_night"]}
    if p["occasion"] in occasion_votes:
        signals["occasion"] = df[occasion_votes[p["occasion"]]].mean(axis=1).to_numpy()
    # Signal 5, strength: 1 if the perfume's level (light, moderate, strong) is in the asked range,
    # 0.5 if one level away, 0 otherwise.
    if p["intensity"]:
        signals["intensity"] = level_fit(eng.intensity_level, *p["intensity"])
    # Signal 6, emotion: each emotion has 4 typical accords (EMOTION_ACCORDS). A perfume scores the
    # strength of its strongest one. Several emotions: their mean.
    if p["emotions"]:
        per = [df[[f"accord_{x}" for x in EMOTION_ACCORDS.get(e, []) if x in eng.accords]].max(axis=1).to_numpy()
               for e in p["emotions"] if e in EMOTION_ACCORDS]
        if per:
            signals["emotion"] = np.mean(per, axis=0)

    # Weighted mean over the asked signals only: sum(Wi * Si) / sum(Wi), the brief's formula.
    # A signal nobody asked for is left out, rather than counted as a neutral 0.5.
    total = sum(WEIGHTS[k] for k in signals)
    score = sum(WEIGHTS[k] * v for k, v in signals.items()) / total if signals else np.zeros(eng.n)

    # Filters and penalties:
    # - a strict budget removes, "around $150" lowers the score smoothly above $150
    #   (budget_fit from 1 to 0, see budget_membership),
    # - avoided scents remove,
    # - the other gender is kept but ranked lower,
    # - the reference perfume is removed (the user already has it).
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
    if p["reference"] is not None:
        keep[p["reference"]] = False
    # Each penalty is a factor (1 = no penalty), kept per perfume so the card can show it (contract v4.10).
    f_avoid = np.ones(eng.n)
    if (keep & ~avoided).sum() >= 3:   # if avoiding leaves fewer than 3, it becomes a penalty instead
        keep &= ~avoided
    else:
        f_avoid = np.where(avoided, AVOID_PENALTY, 1.0)
    f_budget = FLOOR + (1 - FLOOR) * budget_fit
    f_gender = np.ones(eng.n)
    if p["gender"] in ("for women", "for men"):
        other = (df["gender"] != p["gender"]) & (df["gender"] != "unisex")
        f_gender = np.where(other, GENDER_PENALTY, 1.0)
    base = score
    score = base * f_avoid * f_budget * f_gender

    table = pd.DataFrame({"score": score, "base": base, "keep": keep, "budget_fit": budget_fit, "price": price,
                          "f_budget": f_budget, "f_gender": f_gender, "f_avoid": f_avoid,
                          "evidence_cos": evidence_cos, "evidence_idx": evidence_idx,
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
    if p["reference"] is not None:
        ref = get_engine().df.loc[p["reference"], "name"]
        close = float(get_engine().reference_score(p["reference"])[i])
        if close >= 0.7:
            text += f" Close to {ref} ({close:.2f} accord similarity)."
    # What to avoid, per perfume and in the user's words: absent, only a light touch, or present
    # (kept with a penalty when avoiding it would leave fewer than 3 perfumes).
    for v in sorted(p["avoid"]):
        said = p["avoid_words"].get(v, f"no {v}")
        if v in get_engine().accords:
            strength = float(x[f"accord_{v}"])
            how = (f"it has no {v} accord" if strength == 0 else f"{v} is only a light touch here" if strength < AVOID_STRENGTH
                   else f"{v} is strong here, so it was ranked lower")
        else:
            how = f"{v} is in it, so it was ranked lower" if get_engine().note_score(v)[i] else f"no {v} in it"
        text += f" “{said[0].upper() + said[1:]}”: {how}."
    return text[0].upper() + text[1:]


def not_understood(p: dict, table: pd.DataFrame) -> str | None:
    """Why there is nothing to rank (B1, B2), or None when the request says what the user wants.

    A wish is a scent, a season, an occasion, a strength, a feeling or a perfume they love, from the
    sentence or the questionnaire, or a description that is close to at least one perfume's.
    - "onlyLimits": only things to avoid, a budget or a gender ("I hate vanilla"). Every perfume
      would score 0, so the order would be arbitrary.
    - "unreadable": nothing at all ("asdf qwerty"). The best description is always rescaled to 1.00,
      so a top 3 would look confident while being noise.
    UNDERSTOOD_COSINE (0.45) was set on 15 nonsense and 20 real sentences: nonsense reached 0.42 at most,
    but one real sentence ("like my grandmother's house") sits at 0.34. Hence "Show the closest anyway".
    """
    wish = any([p["accords"], p["notes"], p["families"], p["seasons"], p["occasion"], p["intensity"],
                p["emotions"], p["reference"] is not None])
    close = table["evidence_cos"].max() >= UNDERSTOOD_COSINE   # NaN (no description signal) is False
    if wish or close:
        return None
    return "onlyLimits" if p["avoid"] or p["budget"] is not None or p["gender"] else "unreadable"


def recommend(answers: dict, chips: dict | None = None, n: int = 3, anyway: bool = False) -> dict:
    """The /recommend answer: read the text (if the app sent no chips), score every perfume,
    keep the n best that pass the filters, and explain each one.
    When nothing in the request says what the user wants, no perfume is returned and
    `notUnderstood` says why, unless `anyway` (the user asked for the closest ones regardless)."""
    eng = get_engine()
    a = {**_empty_answers(), **answers}
    chips = chips or {}
    kept = chips.get("kept")
    if kept is None:   # no chips sent: read the text ourselves
        removed = chips.get("removed", [])
        kept = [c for c in interpret(a["description"], a, removed)["chips"] if not is_removed(c["id"], removed)]
    table, p = score_all(a, kept)
    reason = None if anyway else not_understood(p, table)
    if reason:
        table = table.iloc[0:0]   # nothing to rank: no results, no budget suggestions
    signal_cols = [c for c in table.columns if c.startswith("s_")]
    # Share of each asked signal in the weighted mean: its weight divided by the sum of the asked weights.
    total = sum(WEIGHTS[c[2:]] for c in signal_cols)
    share = {c[2:]: WEIGHTS[c[2:]] / total for c in signal_cols}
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
            "image": x["image_url"] if isinstance(x["image_url"], str) else None,   # Fragrantica's bottle picture
            "score": round(float(row["score"]), 2), "breakdown": breakdown, "matched": matched[:5],
            "explanation": explain(i, p, matched, signals),
            # Semantic evidence (brief requirement 6): the description sentence closest to the user's
            # text, and its raw cosine similarity (before the rescaling used in the score).
            "evidence": None if row["evidence_idx"] < 0 else
                        {"sentence": eng.sentences[int(row["evidence_idx"])], "cosine": round(float(row["evidence_cos"]), 2)},
            # How the score is built (brief requirements 5 and 6): each signal's points, share x coverage.
            # They add up to the score before penalties. Then each penalty multiplies it.
            "contributions": {k: round(share[k] * signals[k], 3) if k in signals else None
                              for k in ["description", "family", "emotion", "occasion", "season", "intensity"]},
            "adjustments": [{"reason": reason, "factor": round(float(row[col]), 2)}
                            for reason, col in [("budget", "f_budget"), ("gender", "f_gender"), ("avoid", "f_avoid")]
                            if row[col] < 0.995],
        })
    # Same open questions as in interpret(), so the results page can still ask them.
    blanks = []
    if p["budget"] is None and not any(c["type"] == "budget" for c in kept) and "budgetMax" not in a["clarifications"]:
        blanks.append({"id": "field:budgetMax", "span": None, "word": None, **FIELD_BLANKS["budgetMax"]})
    if not p["occasion"]:
        blanks.append({"id": "field:occasion", "span": None, "word": None, **FIELD_BLANKS["occasion"]})
    if not p["seasons"]:
        blanks.append({"id": "field:seasons", "span": None, "word": None, **FIELD_BLANKS["seasons"]})
    return {"profileSummary": f"Searched for: {build_reading(kept, a)}.", "results": results,
            "blanks": blanks, "catalogueSize": eng.n, "weights": dict(WEIGHTS),
            "relaxations": relaxations(a, kept, p, len(results)) if len(results) < n and not reason else [],
            "notUnderstood": reason}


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
