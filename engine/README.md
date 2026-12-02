# engine/

The recommendation engine: SBERT (`all-MiniLM-L6-v2`), rules and a weighted score. Nothing is trained on the 255 perfumes.

```python
from engine import interpret, recommend      # from the repo root

interpret("something woody for the evening, around $150")    # what was understood: chips and blanks
recommend({"description": "something woody for the evening, around $150"})   # top 3 with breakdown and explanation
```

Request and response shapes: `docs/api-contract.md` and `web/src/types.ts`.

| Path | What |
|---|---|
| `perfume_engine.py` | the engine. Constants (weights, thresholds) are at the top |
| `notebooks/01_first_ranking.ipynb` | first exploration of the model (tokens, shapes) |
| `notebooks/02_description_ranking.ipynb` | description versions A, B, C, graded: B is kept |
| `notebooks/03_combined_score.ipynb` | season matcher and the first combined score |
| `notebooks/04_engine.ipynb` | the full engine and its evaluation |
| `eval/` | test sentences, grades (`labels.csv`) and the sheet of perfumes still to grade |
| `tests/` | contract tests: `python -m pytest engine/tests -q` |
| `cache/` | saved embeddings, rebuilt automatically (not committed) |

Data: `data/processed/perfumes.csv`, built by `data/01_raw_data_processing.ipynb`.
