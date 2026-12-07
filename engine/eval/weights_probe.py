"""Weight sensitivity test on the 10 graded evaluation sentences.

Run from the repository root:   python engine/eval/weights_probe.py

What it does (see docs/method.md, section 7):
1. For each evaluation sentence, read it and score every perfume with the engine, exactly as /recommend does.
2. Change the weights (WEIGHTS in perfume_engine.py), take the top 3, and look up their grades in labels.csv.
3. Print the mean grade of the top 3 (0 to 2), counting only perfumes that were graded, and how many were not.
Nothing is written to disk and the engine's weights are restored after each run.
"""
import json
import sys
import warnings

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")
sys.path.insert(0, ".")
from engine import perfume_engine as pe

sentences = json.load(open("engine/eval/sentences.json"))
labels = pd.read_csv("engine/eval/labels.csv")
grade = {(r.query_id, r.url): r.relevance for r in labels.itertuples() if pd.notna(r.relevance)}
urls = pe.get_engine().df["url"].tolist()

# Read each sentence once: the chips do not depend on the weights.
prepared = {}
for s in sentences:
    answers = {**pe._empty_answers(), "description": s["query"]}
    chips = pe.interpret(s["query"], answers, [])["chips"]
    table, _ = pe.score_all(answers, chips)
    prepared[s["id"]] = (answers, chips, [c[2:] for c in table.columns if c.startswith("s_")])


def run(weights: dict) -> dict:
    """Top 3 of each sentence with these weights: (mean known grade, number ungraded, positions)."""
    saved = dict(pe.WEIGHTS)
    pe.WEIGHTS.update(weights)
    out = {}
    try:
        for s in sentences:
            answers, chips, _ = prepared[s["id"]]
            table, _ = pe.score_all(answers, chips)
            top = table[table["keep"]].sort_values("score", ascending=False).head(3).index
            grades = [grade.get((s["id"], urls[i])) for i in top]
            known = [g for g in grades if g is not None]
            out[s["id"]] = (np.mean(known) if known else np.nan, len(grades) - len(known), list(top))
    finally:
        pe.WEIGHTS.clear()
        pe.WEIGHTS.update(saved)
    return out


def summary(result: dict) -> str:
    mean = np.nanmean([v[0] for v in result.values()])
    return f"mean grade {mean:.2f}, ungraded perfumes in the top 3s: {sum(v[1] for v in result.values())}"


print("Signals asked by each sentence")
for sid, (_, _, signals) in prepared.items():
    print(f"  {sid}: {', '.join(signals)}")

current = run({})
print("\nWeights as committed:", summary(current))

print("\nOne weight set to 0")
for name in pe.WEIGHTS:
    print(f"  {name:<12}", summary(run({name: 0.0})))

print("\nShare of the description (the other weights keep their proportions)")
others = {k: v for k, v in pe.WEIGHTS.items() if k != "description"}
total = sum(others.values())
for share in [0.2, 0.3, 0.4, 0.5, 0.6, 0.8]:
    result = run({"description": share, **{k: (1 - share) * v / total for k, v in others.items()}})
    same = sum(set(result[k][2]) == set(current[k][2]) for k in result)
    print(f"  {share:.1f}  {summary(result)}, same top 3 as now: {same}/10")
