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
  graded, and the team chose not to grade them, so that comparison is not fair (notebook 04, section 4, and
  section 8 below).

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

## 7. Why these weights

The score is the brief's formula, `sum(Wi * Si) / sum(Wi)`, taken over the signals the request asks for.
The weights are in `WEIGHTS` at the top of `engine/perfume_engine.py`:

| Signal | Weight | Where its score comes from |
|---|---|---|
| description | 0.40 | best matching sentence of the description (version B), rescaled to 0..1 |
| family (accords, notes, families) | 0.25 | strength of the asked accords and notes in the perfume |
| season | 0.10 | share of Fragrantica votes for the asked season |
| occasion | 0.10 | day or night votes (section 6) |
| strength | 0.10 | 1 if the level is the asked one, 0.5 if one level away |
| mood | 0.05 | strength of the accords typical of the feeling |

**How they were chosen.** By design, not by fitting. The description carries the meaning of the sentence, so
it gets the largest weight. The scent signals are the next most direct match. Season, occasion and strength
are secondary, because they come from votes and rules that describe the use of a perfume rather than its
scent. Mood is lowest because it is the least direct link (a feeling mapped to four typical accords).

**What we tested.** `engine/eval/weights_probe.py` runs the engine on the 10 evaluation sentences with other
weights, takes the top 3 and averages their grades from `labels.csv` (0 to 2). Results on the committed engine:

| Test | Mean grade of the top 3 |
|---|---|
| Weights as committed (description 0.40) | 1.43 |
| Description share 0.2, 0.3, 0.5 | 1.52, 1.43, 1.39 |
| Description share 0.6, 0.8 | 1.24, 1.03 |
| Scent signals (family) switched off | 1.05 |
| Season, occasion, strength or mood switched off | 1.41 to 1.43 |

**What this shows**
- Between 0.2 and 0.5 the description share makes no difference we can measure. The gaps (1.39 to 1.52) are
  smaller than what 10 sentences and one grader can separate, so we **kept 0.40** as a mid-range value.
- Above 0.6 the result gets worse, and the scent signals clearly matter: with the family signal off the mean
  falls from 1.43 to 1.05. The description alone is not enough, which supports combining signals.
- Season, occasion, strength and mood **could not be tuned**. Only 2 of the 10 sentences ask for a season or an
  occasion, and none asks for a strength or a feeling. Switching them off changes the mean by 0.02 at most.
  Their weights are design choices, not results.

**Limits of this test**
- 10 sentences, graded once by one person.
- Perfumes nobody graded are **left out** of the mean, not counted as bad. With other weights, the engine
  shows more of them (13 in the top 3s with the committed weights, 16 at a description share of 0.2), so the
  comparison is less reliable at the edges. We chose not to grade more (see section 8).
- A weight is a **relative weight on rescaled scores**, not an importance. The description score is rescaled so
  the best perfume gets 1.00 and its values vary little between perfumes (standard deviation about 0.16 on one
  sentence), while the family score varies more (about 0.23). A weight of 0.40 on description therefore does not
  mean the description decides 40 % of the ranking.
- A weight only matters when signals appear together. A request with a description only is ranked by the
  description alone.

## 8. Evaluation is the hardest part of this project

We say this plainly because it shaped what we could and could not claim.

- **There is no ground truth.** "Which perfume fits a cosy winter evening?" has no measurable answer. We rely on
  human grades (0, 1, 2), which are subjective.
- **Grading is expensive.** We graded 116 perfumes by pooling (the top 5 of each version, shuffled, graded
  without knowing which version found them). Each change to the engine surfaces perfumes nobody graded. 13 are
  still waiting in `engine/eval/to_grade.csv`, so **we do not claim that the full engine beats version B**.
  On the graded perfumes only, the engine scored higher on 7 sentences, lower on 1 and equal on 1.
- **The test set is small and was used to decide.** 10 sentences, written with Gemini, graded by one person. The
  same sentences were used to choose version B and to look at the weights, so the scores are optimistic. The
  mean of 0.93 for version B is a grade on a 0 to 2 scale, not an accuracy.
- **The test set does not cover the whole engine.** It exercises the description and the scent signals. Season,
  occasion, strength and mood are almost absent, so they have no measured result beyond the season test below.
- **Some questions can't be judged from the grading source.** We graded from Fragrantica, which has no prices,
  so the budget sentence (`eval_09`) says nothing about the budget feature.
- **One sentence scores 0 for every version** (`eval_10`, a coffee-and-baked-goods scent), probably because the
  catalogue has few such perfumes. It is a limit of the data, not only of the method.
- **Small test sets move.** The season guess on the 12 seasonal phrases was reported as 8 of 12, then 6 of 12,
  then 3 of 12, with 0 seasons invented each time. The setup changed between the measures (threshold 0.18 then
  0.25, a fifth season word) and we did not record every reason. The README carried the old figure for a while.
  We now quote 3 of 12. The threshold (0.25) was chosen on these phrases, so it is not validated.

**What we did instead**
- Rules that can be checked without human grades are covered by automatic tests (`engine/tests`): budget,
  negation, the contract with the app.
- We report every figure with its size and its limits, and we keep the dead ends (the season prototypes that
  scored 3 of 12) in the story.

**What we would do with more time**
- 30 or more sentences from several people, with a part kept aside and never used to choose anything.
- Two or more graders per sentence, and a measure of how often they agree.
- Sentences that ask for a season, an occasion, a strength or a feeling, so each signal can be switched on and off.
- Grade the 13 waiting perfumes, then compare the full engine with version B fairly.

## 9. When nothing is understood, rank nothing

A ranking always has a first place. Before 7 Dec, "asdf qwerty" got a top 3 with the first perfume at
100 %, because the description score is rescaled so the best perfume of the catalogue gets 1.00. The
number was a rank, not a confidence, but it looked like one.

**The rule** (`not_understood` in `engine/perfume_engine.py`, contract v4.12): no perfume is ranked when
- the sentence has no reading (no scent, season, occasion, strength or feeling),
- the questionnaire adds no wish,
- and the sentence's best cosine similarity with any description sentence is under **0.45**.

The app then says why: "unreadable" when nothing at all was understood, "onlyLimits" when the request only
says what to avoid, a budget or a gender ("I hate vanilla"), since every perfume would tie at 0.

**Where 0.45 comes from:** 15 nonsense sentences (such as "asdf qwerty" and "hello") reached
0.42 at most. 20 real requests without any reading scored 0.50 to 0.73, except one: "like my grandmother's
house" at 0.34. A small sample again, chosen and checked on the same sentences. Because a real request can
fall under the line, the app offers **"Show the closest anyway"**, which ranks regardless.

**Related choice, the user's words:** the summary and the cards quote what the user wrote for things to
avoid ("not too sweet") rather than a rewording ("no sweet"), and each card says what it means for that
perfume ("it has no sweet accord", "sweet is only a light touch here"). The brief asks for a profile summary
the user can check, and their own words are easier to check than ours.
