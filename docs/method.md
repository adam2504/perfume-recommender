# Why SBERT and cosine similarity

The brief (requirement 3) asks to compare sentence models with classic word embeddings and to explain
the choice. This page gives each reason with the result behind it. Where a claim was not measured, it
says so.

**Words used here**
- **Embedding:** a list of numbers that stands for a text. Texts with close meanings get close lists.
- **Word embedding** (Word2Vec, GloVe, fastText): one fixed list per word, whatever the sentence.
- **Sentence embedding** (SBERT): one list for a whole text, computed from all its words together.
- **Cosine similarity:** how much two embeddings point the same way, from -1 to 1.

## 1. Why a sentence model

The user writes a sentence ("a fresh citrus scent for hot summer days"), and the perfumes are described
in sentences. The engine compares the two.

| Claim | Result | Where |
|---|---|---|
| Comparing sentence with sentence works better than one vector per description | Version B (best sentence of each description) gets a mean grade of **0.93** out of 2, against 0.73 for one vector per whole description | notebook 02, section 9 |
| Long descriptions must be split | The model reads 256 tokens at most. 22 of the 255 descriptions are longer, so their end would be ignored | notebook 01, notebook 02 section 3 |
| A sentence model places everyday words on the right accord, a word model does not | "lemony", "honeyed", "oceanic"… matched to the 64 accord names: SBERT **7 of 10**, GloVe **1 of 10** | notebook 05, section 4 |
| A fixed word list leaves gaps | "vanillic" is not in GloVe's 400,000 words, so it has no vector. SBERT cuts unknown words into known pieces | notebook 05, section 4 |
| Matching a feeling with a sentence per emotion beats matching it with the emotion word | **8 of 8** right with one sentence per emotion, 3 of 8 with the bare words | notebook 05, section 5 |

**Where the two kinds of model are level.** Guessing the season of an indirect phrase ("crackling
fireplace smoke, wool blankets" → winter) is hard for both: with the best threshold for each, GloVe gets
11 of 20 right answers and SBERT 12 of 20, and neither invents a season on the 8 neutral phrases
(notebook 05, sections 2 and 3). So the season result is not used to justify SBERT. It explains why the
indirect season only counts 0.10 in the score and is used only when no season word is written.

**Why this SBERT model (all-MiniLM-L6-v2).** It is small (6 layers, 384 numbers per text, about
22 million parameters), so it runs on a CPU: about 30 ms per ranking on a laptop and about 0.5 s on
Render's free plan (`docs/deployment.md`). A larger sentence model was not tried.

## 2. Why cosine similarity

| Claim | Result | Where |
|---|---|---|
| The model is built for it | Its last layer scales every embedding to length 1 (`Normalize` in the printed model), and it was trained so that close meanings get a high cosine ([model card](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)) | notebook 01 |
| It ignores length | A short user sentence and a long description sentence are compared by direction only. With length-1 vectors the cosine equals the dot product, so one matrix product scores all 1,775 description sentences | `Engine.description_match` |
| Its raw values sit in a narrow band | For one sentence, the best cosine per perfume goes from 0.13 to 0.63. That is why the description signal is rescaled to 0..1 before the weighted mean | notebook 03, section 6 |
| The value is shown to the user | Each card quotes the closest sentence of the perfume's description with its cosine | `recommend()`, `evidence` |

Euclidean distance would give the same ranking here (for length-1 vectors, distance² = 2 − 2 × cosine).
Cosine is kept because it reads more simply (1 = same meaning).

## 3. Why not a cross-encoder

A cross-encoder reads the user's sentence and one description **together** and outputs one relevance
score. It is usually more accurate than comparing two separate embeddings, but:
- it needs one model pass per (sentence, perfume) pair: 1,775 passes per request at the sentence level,
  against 1 pass for SBERT (the description embeddings are computed once and cached),
- it gives no embedding, so the same model could not also match words to accords, guess the season or
  read the feeling,
- it gives a score, not the closest sentence with a cosine that the card can show.

**Not measured.** A cross-encoder could later re-rank only SBERT's top 20 (20 passes). That would need
the graded sentences of notebooks 02 and 04 to show it helps.

## 4. Why not an LLM

- **Explainability:** every number in a card comes from a named signal with a weight (`WEIGHTS` in the
  engine), so a result can be traced and argued. An LLM's ranking cannot be broken down that way.
- **Same answer every time:** the same request always gives the same ranking, which the tests rely on
  (`engine/tests/test_engine.py`).
- **Cost and privacy:** no API key, no per-request cost, and the user's sentence never leaves our server.
- **The goal of the project** is an NLP model whose choices are measured (notebooks 02 to 05), not a
  prompt.

**Not measured.** We did not compare against an LLM's recommendations.

## 5. Limits

- Small test sets graded by one person: 10 request sentences, 20 season phrases, 10 words, 11 feelings.
  A difference of one or two answers can be chance.
- The thresholds (season 0.25, word 0.65, emotion 0.33) were chosen on the same phrases they are
  measured on.
- GloVe was tried in its 100-number version only. fastText was not tried: its English vectors are about
  1 GB, and it keeps the main limit seen here (one vector per word, a phrase is the mean of its words).
- The full engine scores 1.43 out of 2 against 0.93 for version B alone, but 13 of its perfumes are not
  graded yet, so that comparison is not fair yet (notebook 04, section 4).

## 6. How the occasion is scored

The dataset has no occasion column. It only has Fragrantica users' votes for day and night (and for the
four seasons). So an occasion is scored with the votes that fit it:

| Occasion | Votes used |
|---|---|
| office (work, school), every day (daily, weekend) | day |
| evening (night, date, party, dinner) | night |
| cozy winter | mean of winter and night |

This is a rule we chose, not something learned. It reads the occasion from the text by fixed words
("work" → office, "date" or "party" → evening, "cozy" → cozy winter) or from the questionnaire, and counts 0.10 in the score. The rule is written at
the scoring line in `score_all()` in `engine/perfume_engine.py`.
