# engine/eval/

Sentences and grades used to test the engine, not the dataset.

| File | What |
|---|---|
| `sentences.json` | 10 test sentences, drafted with Gemini |
| `labels.csv` | grades (0 no, 1 acceptable, 2 good) for perfumes found by the tested versions |
| `to_grade.csv` | perfumes found by the full engine that have no grade yet. Fill `relevance`, then rerun notebook 04 |
| `season_phrases.json` | 20 phrases to test the season matcher (notebook 03) |

Grades are given without knowing which version found a perfume.
