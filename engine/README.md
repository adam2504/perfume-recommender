# engine/

Owner: NLP engine teammate.

Embeddings + cosine similarity + scoring. Must expose two Python functions that the API wraps:

- `interpret(text) -> {"chips": [...]}`
- `recommend(answers, chips) -> {"profileSummary", "results", "blanks"}`

Exact shapes: `docs/api-contract.md`. Each result needs a per-category `breakdown`
(description, family, emotion, occasion, season, intensity), not only a final score.
