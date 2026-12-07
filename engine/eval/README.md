# engine/eval/

Sentences and grades used to test the engine, not the dataset. How they were used, and their limits: [`docs/method.md`](../../docs/method.md), sections 5, 7 and 8.

| File | What |
|---|---|
| `sentences.json` | 10 test sentences, drafted with Gemini |
| `labels.csv` | grades (0 no, 1 acceptable, 2 good) for perfumes found by the tested versions, 116 perfumes graded by pooling |
| `to_grade.csv` | 13 perfumes found by the full engine that have no grade. The team chose not to grade more (7 Dec 2026), so the full engine is not claimed to beat version B. To grade later: fill `relevance`, then rerun notebook 04 |
| `season_phrases.json` | 20 phrases to test the season guess (notebooks 03 and 05) |
| `weights_probe.py` | reruns the 10 sentences with other weights and prints the mean grade per setting (`docs/method.md` section 7) |

Grades are given without knowing which version found a perfume.

```bash
python engine/eval/weights_probe.py     # from the repo root
```
