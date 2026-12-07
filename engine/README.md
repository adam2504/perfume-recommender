# engine/

The recommendation engine: SBERT (`all-MiniLM-L6-v2`), rules and a weighted score. Nothing is trained on the 255 perfumes.

```python
from engine import interpret, recommend      # from the repo root

interpret("something woody for the evening, around $150")    # what was understood: chips and blanks
recommend({"description": "something woody for the evening, around $150"})   # top 3 with breakdown and explanation
```

**The pipeline** (each step is commented in `perfume_engine.py`, with a glossary at the top):
1. **Read** the sentence (`interpret`): budget, negations, scent words written or found by meaning, season, occasion, gift, gender, strength, then a season guessed from the whole sentence.
2. **Build the profile** (`profile`): the readings kept, merged with the questionnaire (its free-text answers included).
3. **Score** every perfume (`score_all`): one signal per thing asked, a weighted mean, then the filters and penalties.
4. **Check** that something was understood (`not_understood`), otherwise rank nothing.
5. **Explain** the top 3 (`recommend`, `explain`): points per signal, penalties, the closest description sentence, a sentence built from templates.

Why these models, thresholds and weights: [`docs/method.md`](../docs/method.md). Request and response shapes: [`docs/api-contract.md`](../docs/api-contract.md) and `web/src/types.ts`.

| Path | What |
|---|---|
| `perfume_engine.py` | the engine. Constants (weights, thresholds, penalties) are at the top |
| `season_prototypes.json` | everyday scenes per season, tried in notebook 03 to guess a season (3 of 12, a dead end kept for the record). The engine compares the sentence with season words instead (`guess_season`) |
| `notebooks/01_first_ranking.ipynb` | first exploration of the model (tokens, shapes) |
| `notebooks/02_description_ranking.ipynb` | description versions A, B, C, graded: B is kept |
| `notebooks/03_combined_score.ipynb` | season matcher and the first combined score |
| `notebooks/04_engine.ipynb` | the full engine and its evaluation |
| `notebooks/05_classic_embeddings.ipynb` | GloVe against SBERT on season phrases and everyday scent words (brief, requirement 3) |
| `eval/` | test sentences, grades, the weights test. See [`eval/README.md`](eval/README.md) |
| `tests/` | 16 tests: `python -m pytest engine/tests -q` |
| `cache/` | saved embeddings, rebuilt automatically (not committed) |

Data: `data/processed/perfumes.csv`, built by `data/01_raw_data_processing.ipynb`.
