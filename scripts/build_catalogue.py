"""Build the web mock engine's catalogue from the reference dataset.

data/perfumes.csv (Valentine's dataset, 255 perfumes)  ->  web/src/data/catalogue.json
                                                     +  web/src/data/price_histogram.json

The JSON is what the in-browser mock engine reads, so the UI shows REAL perfumes and the real
vocabulary (64 accords, 415 notes, 9 families) before the Python engine exists.
Run again whenever perfumes.csv changes:

    python3 scripts/build_catalogue.py
"""
from __future__ import annotations

import csv
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "perfumes.csv"
PROCESSED = ROOT / "data" / "processed" / "perfumes.csv"   # only for the bottle image (image_url)
OUT = ROOT / "web" / "src" / "data" / "catalogue.json"
HIST = ROOT / "web" / "src" / "data" / "price_histogram.json"
LEVELS = ROOT / "web" / "src" / "data" / "levels.json"
LIST_SEP = chr(59)  # list cells in perfumes.csv are separated by a semicolon

# Accord -> family grouping: same choice as Valentine's notebook 01 (cell 6), so the mock reads
# words the way the dataset was built. "musky" and "powdery" are textures, not families.
FAMILIES = {
    "Citrus & Fresh": ["citrus", "fresh", "green", "fresh spicy", "aldehydic", "soapy", "pear"],
    "Aquatic": ["aquatic", "marine", "ozonic", "salty", "mineral", "metallic"],
    "Floral": ["floral", "white floral", "rose", "yellow floral", "iris", "violet", "tuberose"],
    "Fruity": ["fruity", "tropical", "cherry", "coconut", "sour"],
    "Gourmand": ["vanilla", "sweet", "caramel", "almond", "honey", "nutty", "lactonic", "coffee",
                 "cacao", "chocolate", "rum", "whiskey", "alcohol", "coca-cola", "beeswax", "savory"],
    "Amber & Spicy": ["amber", "warm spicy", "soft spicy", "cinnamon", "balsamic", "anis"],
    "Woody": ["woody", "earthy", "patchouli", "mossy", "oud", "terpenic", "cannabis", "camphor"],
    "Aromatic": ["aromatic", "lavender", "herbal"],
    "Leather & Smoky": ["leather", "smoky", "tobacco", "animalic"],
}
ACCORD_FAMILY = {a: f for f, accords in FAMILIES.items() for a in accords}


def split(value: str) -> list[str]:
    """Split a list cell into lower-case items, without empty items."""
    return [x.strip().lower() for x in (value or "").split(LIST_SEP) if x.strip()]


HEAVY = {"Gourmand", "Amber & Spicy", "Woody", "Leather & Smoky"}
LIGHT = {"Citrus & Fresh", "Aquatic"}


def longevity_estimate(name: str, accords: list[str]) -> float:
    """ESTIMATE of how long a perfume lasts (the dataset has no longevity column).
    Concentration read in the name (extrait / parfum last longer than eau de toilette / cologne),
    plus the weight of its main accords (woods, ambers, gourmands last, citrus and aquatics fade).
    Higher = longer. Turned into short / moderate / long by terciles below."""
    n = name.lower()
    score = 0.0
    if re.search(r"\b(extrait|elixir|intense|absolu)\b", n) or re.search(r"(?<!eau de )\bparfum\b", n):
        score += 1
    if re.search(r"eau de toilette|cologne|eau fraiche|\bmist\b|splash", n):
        score -= 1
    for a in accords[:5]:
        fam = ACCORD_FAMILY.get(a)
        score += 0.4 if fam in HEAVY else -0.4 if fam in LIGHT else 0
    return score


def short_description(text: str, limit: int = 280) -> str:
    """First sentences of the description, cut at a sentence end when possible."""
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= limit:
        return text
    cut = text[:limit]
    end = max(cut.rfind(". "), cut.rfind("! "))
    return (cut[: end + 1] if end > 80 else cut.rsplit(" ", 1)[0] + "…").strip()


def main() -> None:
    rows = list(csv.DictReader(SRC.open(encoding="utf-8")))
    # Bottle image: Fragrantica's picture, shown from its server (not copied into the repo).
    # Matched by name, which is unique in both files.
    image_of = {r["name"].lower(): r["image_url"] for r in csv.DictReader(PROCESSED.open(encoding="utf-8"))}
    perfumes = []
    accord_count: Counter[str] = Counter()
    note_count: Counter[str] = Counter()

    for r in rows:
        accords = split(r["accords_list"])
        notes = list(dict.fromkeys(split(r["top_notes"]) + split(r["middle_notes"]) + split(r["base_notes"])))
        accord_count.update(accords)
        note_count.update(notes)
        price = r["price_per_100ml_usd"].strip()
        perfumes.append({
            "id": r["perfume_id"],
            "name": r["name"],
            "brand": r["brand"],
            "gender": r["gender"],
            "family": r["family"],
            "family2": r["family_2"] or None,
            "accords": accords,
            "notes": notes,
            "description": short_description(r["description_clean"]),
            "seasons": split(r["seasons"]),
            "time": split(r["time_of_day"]),
            "occasion": split(r["occasion"]),
            "intensity": r["intensity"],
            "longevityScore": longevity_estimate(r["name"], accords),
            "price": round(float(price), 2) if price else None,  # US$ for 100 ml, None = unknown
            "tier": r["price_tier"],
            "image": image_of.get(r["name"].lower()),
        })

    vocab = {
        "families": list(FAMILIES),
        # accord -> family (None for textures like "musky", "powdery")
        "accords": {a: ACCORD_FAMILY.get(a) for a, _ in accord_count.most_common()},
        # notes, most frequent first (used to recognise words in the sentence)
        "notes": [n for n, _ in note_count.most_common()],
    }

    # Longevity ESTIMATE -> 3 levels by terciles (about a third of the perfumes in each).
    ranked = sorted(perfumes, key=lambda x: x["longevityScore"])
    for k, x in enumerate(ranked):
        x["longevity"] = ["short", "moderate", "long"][min(2, k * 3 // len(ranked))]
    for x in perfumes:
        del x["longevityScore"]
    count = lambda field, levels: [sum(1 for x in perfumes if x[field] == lv) for lv in levels]
    LEVELS.write_text(json.dumps({
        "intensity": count("intensity", ["light", "moderate", "strong"]),
        "longevity": count("longevity", ["short", "moderate", "long"]),
    }), encoding="utf-8")

    # Price histogram for the Refine budget slider: $20 bins from $0 to $400, last bin = $400+.
    # Small file, imported directly (the full catalogue is loaded only when the engine runs).
    prices = [x["price"] for x in perfumes if x["price"] is not None]
    bins = [0] * 21
    for v in prices:
        bins[min(int(v // 20), 20)] += 1
    HIST.write_text(json.dumps({"step": 20, "bins": bins, "count": len(prices),
                                "median": sorted(prices)[len(prices) // 2]}), encoding="utf-8")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"vocab": vocab, "perfumes": perfumes}, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    print(f"{len(perfumes)} perfumes, {len(vocab['accords'])} accords, {len(vocab['notes'])} notes -> "
          f"{OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
