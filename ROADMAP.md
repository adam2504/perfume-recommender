# Roadmap: what's left, in order

The single list of what remains, so nothing gets lost. **Last updated 7 Dec 2026, night.** Built on 6 Dec 2026 from three audits (engine and API, interface, ML and evaluation) and the brief (*Projet : Analyse sémantique et systèmes intelligents de recommandation contextuelle*, theme 6).

**How to use it**
- Tick an item when it's done **and checked**, and add the commit next to it.
- New idea or bug: add it to the right section with its source, rather than keeping it in a chat.
- **Presentation: Tuesday 8 Dec 2026.** It doesn't cut the list: the project's end goal is a portfolio piece, so everything here stays, in order. What's ready by Tuesday gets presented.

**Priorities**
- **P0, the grade:** a requirement of the brief that is missing or weak.
- **P1, the demo:** something that can break or mislead in front of the class.
- **P2, quality:** tests, robustness, documentation.
- **P3, polish:** interface details, nice to have.

**Sources:** `brief` = the PDF, `eng` = engine and API audit, `ui` = interface audit, `ml` = ML and evaluation audit. ✓ = checked by running it, the rest is reported and still to confirm.

---

## Decisions (taken 6 Dec 2026)

| # | Question | Decision | What follows |
|---|---|---|---|
| D1 | Deadline | Presentation on Tuesday 8 Dec. The roadmap stays the same: the goal is the portfolio | nothing is dropped, order unchanged |
| D2 | App name | **Perfume recommender**, plain | done in the app (header, tab title), README screenshots retaken |
| D3 | Perfumes without an exact price (73 of 255 ✓) | **Kept**, with the price shown as an estimate | done: cards say "about $60 / 100 ml" with a "price is an estimate" tag. See B3 for the filter wording |
| D4 | French input | **English only**, said in the app and the README | done: "English only" in the header, a line under the empty box, and in the "couldn't read" line. A multilingual model is a possible later addition, not planned |
| D5 | Longevity question | **Removed** (no longevity data in the dataset). Possible future addition, not urgent | done in the questionnaire. The API still accepts the field and ignores it |
| D6 | Render paid plan | **Stay on the free plan** | open the site a few minutes before the demo (B7) |
| D7 | Interface for users who type and press Enter | Design drew screens 9 to 12 (`design_sheet.pen`). **Built: screens 9, 10 and 11 (option A)**. Option B was the fallback, not built | done, see U1 |
| D8 | Who presents what | **Decided by the team** | T4 |

---

## P0: requirements of the brief

| # | Item | Source | Done when | Estimate |
|---|---|---|---|---|
| R1 | [x] **Use the 4 ignored questionnaire answers** in the real engine ✓. Emotion text → closest emotion (one sentence per emotion, 8 of 8 against 3 of 8 for bare words, notebook 05). Reference perfume → found by name, close accord profiles rank higher, the perfume itself is removed. Avoid text → read like "no oud". Has-a-reference "no" → the name is ignored. Longevity was removed (D5), so the slides say why: theme 6 lists "tenue", the dataset has no such data | brief req 1 (free-text answers must be analysed), `eng` | each answer changes the ranking, with a test per answer: 3 new tests (has-a-reference is checked in the reference one), 17 tests in total | 2 h |
| R2 | [x] **Classic word embeddings:** GloVe (100d) against SBERT, same method ✓. Season phrases: level (11 and 12 right answers of 20). Everyday scent words → accord: SBERT 7 of 10, GloVe 1 of 10. fastText not tried (1 GB, same one-vector-per-word limit) | brief req 3, `eng` `ml` `ui` | `engine/notebooks/05_classic_embeddings.ipynb`, tables and conclusion | 2 h |
| R3 | [x] **Written justification** of SBERT and cosine similarity: why a sentence model, why cosine, why not a cross-encoder or an LLM, each claim tied to a result, and what was not measured | brief req 3 ("expliquer pourquoi") | `docs/method.md`, linked from notebook 04 and the README. Left: copy it into the report | 1 h |
| R4 | [x] **Justify the scoring formula and the weights:** the brief's weighted mean over the asked signals, weights chosen by design and tested by ML Scientist on the 10 graded sentences. Description share 0.2 to 0.5: no measurable difference, 0.40 kept. Scent signals off: 1.43 → 1.05. Season, occasion, strength and mood could not be tuned (the sentences barely ask for them) | brief req 4, `eng` `ml` | `docs/method.md` sections 7 and 8, `engine/eval/weights_probe.py` to rerun the test | 1 to 2 h |
| R5 | [x] **Show the semantic evidence** on each card ✓: the closest sentence of the perfume's description, quoted with its cosine | brief req 6 ("montrer comment les résultats sont obtenus"), `ui` | the API returns `evidence` (contract v4.9), the card quotes it | 1.5 h |
| R6 | [x] **Show each signal's contribution** ✓: the API returns `contributions` (coverage × share of the asked weights), `adjustments` (budget, gender, avoid penalties) and `weights` (contract v4.10). The #1 card shows "How the score is built": a stacked bar, then coverage × share = points per category, the penalties and the score. #2 and #3 get a "Points" bar. The radar is kept to compare the three | brief req 5 ("principaux critères") and 6, `ui` | the API returns the weights, the card shows the contribution bar | 1.5 h |
| R7 | [x] **Make the questionnaire visible.** Renamed "Questionnaire" (was "Refine") ✓, its free-text answers change the results (R1). Step 4 of the demo script (B10) opens it | brief req 1, `ui` | shown in the demo | 5 min |
| R8 | [x] **Use the brief's words:** "Coverage score per category" above the bars and on the radar ✓. Left: the slides | brief, expected results | wording updated | 15 min |
| R9 | [ ] **Slides:** semantic analysis first, then scoring, demo, difficulties and how we solved them | brief, deliverables and presentation | slides ready, each member has a part | 3 h |
| R10 | [x] **Documentation in the notebooks:** markdown added to notebooks 01 and 03 (they had none), version B explained in 02, an outdated sentence fixed in 04 and the notebook rerun, new notebook 05 documented | brief, deliverables ("documentation intégrée aux notebooks") | read through, missing markdown added | 1 h |
| R11 | [x] **Comment the engine's steps:** a docstring or comment for each step (read, match, score, filter, explain) and each helper, a glossary at the top | brief, deliverables ("code commenté"), `ml` | a reader follows the pipeline from the comments alone | 1 h |
| R12 | [x] **Explain how occasion is scored:** office and every day → day votes, evening → night votes, cozy winter → winter and night. Comment at the scoring line and `docs/method.md` section 6 | brief req 2, `ml` | one paragraph and a comment at the scoring line | 30 min |
| R13 | [x] **"Stored" profile** ✓: the last 5 searches are kept in the browser (what was typed, the questionnaire, the readings switched off, what the engine understood, the top 3). "Recent" in the header reopens one and searches again. A re-rank updates the latest entry instead of filling the list. "Import answers" next to "Export answers (JSON)" reads an export back. No server, so nothing personal leaves the browser. The server path (Firestore behind an anonymous id) is written in `docs/deployment.md` section 8 | brief req 1, `ml` | decided together, then about 1.5 h | 1.5 h |

Not required: clustering (optional in the brief, a "could" for later), the generative-AI bonuses (an LLM, a chatbot, RAG, an agent). Worth saying in the slides: the questions on vague words ("What kind of fresh?") are close to bonus B, without an LLM.

---

## P1: demo and credibility

| # | Item | Source | Done when | Estimate |
|---|---|---|---|---|
| B1 | [x] **Nonsense input gets a confident answer** ✓: "asdf qwerty" returned 3 perfumes, the first at 1.00 (a rank, not a confidence). Now no top 3 when there is no reading, no questionnaire wish and the best description cosine is under 0.45 (15 nonsense sentences: at most 0.42, real sentences without readings: 0.50 to 0.73, one at 0.34). The app says "I couldn't tell what you're looking for", offers example sentences and "Show the closest anyway" (contract v4.12) | `ml` | no results when nothing is understood | 45 min |
| B2 | [x] **A sentence with only a negation** ✓ ("I hate vanilla", or only a budget) no longer returns 3 perfumes in an arbitrary order: "I know what to avoid, but not what you'd like", same panel as B1 | `ml` | the app asks what the user wants instead | 30 min |
| B3 | [x] **Missing prices** ✓ (D3: kept, estimated). With a budget, a line under the summary names the results without an exact price and says their budget check uses a typical price for their range | `ml` `ui` | the budget line mentions estimates when a result has one | 20 min |
| B4 | [x] **French input** (D4: English only): note on the empty screen and in the "couldn't read" line, README says it. ⚠ The brief's own example (p. 15) is in French, the most likely thing a grader types: the demo starts in English on purpose and says why | `ml` | done, checked on the local app | n/a |
| B5 | [x] **Keep the user's words** ✓: the summary says "not too sweet" (was "no sweet"), and each card quotes it with what it means for that perfume: "Not too sweet": it has no sweet accord / sweet is only a light touch here / it was ranked lower. Words that read oddly alone ("hate vanilla") become "no vanilla". Engine and offline demo, test | `ui`, brief req 6 (profile summary) | the user's phrasing is kept | 30 min |
| B6 | [ ] ~~**Grade the 13 ungraded perfumes**~~ **Dropped (7 Dec):** the team chose not to grade more. So no "engine better than version B" number is quoted anywhere. Kept as open work in Q10 | `ml` | n/a | n/a |
| B7 | [x] **Cold start** ✓: measured on 7 Dec after 18 minutes without traffic, the server answered after **82 s**, then 0.41 s per search. Demo plan: open the site 5 minutes early and run one search (D6, `docs/demo-script.md`) | `eng` | time measured and written in `docs/deployment.md` | 20 min |
| B8 | [x] **Text length limit on the public API** ✓: sentence 1,000 characters, free-text answers 300, lists 100 items of 100 characters, answered with 422 (test). The app's boxes stop at the same lengths | `eng` | `max_length` on the request fields, test for a 422 | 10 min |
| B9 | [x] **Duplicate reading ids** ✓ when a word repeats ("for spring, for spring"): repeats are numbered (`season:spring:2`), switching a reading off also switches off its repeats, in the engine, the app and the offline demo (test) | `eng` ✓ | ids unique, test | 20 min |
| B10 | [x] **Demo script** in `docs/demo-script.md`: the brief's p. 15 example in English, a budget and a negation, an indirect season ("Snow outside, I'm reading by the fire" → winter), the questionnaire, a nonsense sentence, sentences to avoid, backups. Left: rehearse it once on the live site | `ml` | written, rehearsed on the live site | 30 min |

---

## P2: quality, tests, documentation

| # | Item | Source | Estimate |
|---|---|---|---|
| Q1 | [ ] **Automated browser test** of the app (Playwright): fast typing, search, top 3 shown. The fast-typing crash of 6 Dec got through because nothing tests the interface | `eng` | 1 h |
| Q2 | [ ] **Behaviour checks on the live API:** a strict budget is respected, "not sweet" is respected, gender, season | `ml` | 1 h |
| Q3 | [ ] **Keyword baseline** (TF-IDF) on the 10 test sentences, to show what semantics adds | `ml`, optional | 1 h |
| Q4 | [ ] **One source for the contract:** FastAPI `response_model`, or TypeScript types generated from `/openapi.json`. Today both sides are written by hand (that's how removed readings were ignored) | `eng` | 1 h |
| Q5 | [ ] **Offline demo engine drift:** `web/src/api/mock.ts` re-implements the logic and is drifting. Keep it labelled "simplified", or reduce it | `eng` | as needed |
| Q6 | [x] **`engine/eval/README.md`** brought up to date ✓: the weights test, the 13 ungraded perfumes and why, links to `docs/method.md`. `engine/README.md` and `api/README.md` rewritten too | `eng` | 15 min |
| Q7 | [x] **Logs and privacy** ✓: the README has a "Privacy" section (sentences and top 3s logged on the server, lost on each redeploy, saved searches in the browser only), and `docs/deployment.md` says why | `eng` | 10 min |
| Q8 | [ ] **Write the known limits** in the report. Mostly written in `docs/method.md` (section 5 for the models, section 8 for the evaluation): small test sets graded by one person, thresholds chosen on the phrases they are measured on, season 3 of 12. Left: copy into the report, with "smoked" read as tobacco, "orangey" as fruity, "rainy day in a library" | `ml` | 15 min |
| Q9 | [ ] **Check the top result's family** against the request ("a fresh citrus scent for summer" gives a Fruity perfume first) and that its explanation reads well | `ml` | 20 min |
| Q10 | [ ] **Evaluation, the open work** (`docs/method.md` section 8): 30 or more test sentences from several people with a part never used to decide, two graders per sentence and how often they agree, sentences that ask for a season, an occasion, a strength or a feeling (so each signal can be switched on and off), and the 13 perfumes waiting in `engine/eval/to_grade.csv`. Not planned for now: the team chose not to grade more | `ml` | 3 h or more |

---

## P3: interface polish

| # | Item | Source |
|---|---|---|
| U1 | [x] **Users who type and press Enter at once** (D7): 3 example sentences on the empty screen, a "What I assumed" row under "Your top 3" (replaces "Sharpen these results"), a one-time hint, ↓ to reach the readings (Enter opens a card, Esc goes back). Then reworked after Adam's review (Design screen 13): one row per reading above the box (not only the budget), the whole row tinted on hover and linked to its word, "↓ to review the N readings", and the black hint box in place of the grey line on each visit. Checked on the local app, live and offline engines. Not done: Tab into the readings (it would break the normal Tab order), a phone layout check | `ui` |
| U2 | [x] Leftover wording from the dropped "Leaving Blanks" idea: "Open blanks stay editable" and the "Fill a blank" panel are gone | `ui` |
| U3 | [ ] The three cards end with the same sentence ("Loved in summer. No strong sweet."). Lead with what differs | `ui` |
| U4 | [ ] Two main buttons on the in-between screen (the arrow and "Show top 3 now") | `ui` |
| U5 | [ ] Empty area at the bottom of the best-match card. Probably gone since R6 added "How the score is built" to that card. To confirm on a real screen | `ui` |
| U6 | [ ] "Not too sweet" is red, which reads as an error. Use a calmer "avoid" style | `ui` |
| U7 | [ ] 60+ note chips in the questionnaire, with no search | `ui` |
| U8 | [ ] ~~Page title is "web"~~ (fixed). The price slider has no accessible name. The last price bar's label says "between $400 and $420" but means "$400 and more" ✓ | `ui` |
| U9 | [ ] **Pre-demo checks:** 360 px (the start placeholder is clipped behind Refine), touch (hover cards), contrast of grey and amber text, small 10–11 px labels, reduced motion, screenshots for the report | `ui` |
| U10 | [x] After D2: new name in the app, new README screenshots | `ui` `eng` |
| U11 | [ ] The ↓ hint in the box counts only the readings on words ("3 readings"), while the list above can show one more, a season guessed from the whole sentence. The arrow keys can't reach that one, since it has no word | `ui` |
| U12 | [x] Bottle picture on each card, from Fragrantica's image server (contract v4.11). Checked: all 255 links answer, a broken one hides the picture | `ui` |
| U13 | [x] Pointer cursor on every underlined word (a click opens its card) | `ui` |

---

## Team and admin

| # | Item |
|---|---|
| T1 | [ ] Valentine and Marwan accept the GitHub invitations, and know the repo is public |
| T2 | [ ] Marwan's part described in the README credits |
| T3 | [ ] Valentine's own work on the project: pushed to a branch and merged, so nothing is done twice |
| T4 | [ ] Split between the lab and the project agreed |
| T5 | [ ] A 30-minute walkthrough so every member can explain the engine and the scoring (`docs/deployment.md`, notebook 04) |

---

## Suggested order

Done by 7 Dec: R1 to R8, R10 to R13 (all the P0 items that are code or writing), B1 to B5 and B7 to B10 (all of P1, B6 was dropped).

1. **Before Tuesday's presentation (8 Dec):**
   - R9 slides, with the demo script (`docs/demo-script.md`) inside them, rehearsed once on the live site
   - open the site 5 minutes early (free plan, B7)
   - U9: a quick look on a phone and at 360 px
   - T5: every member can explain the engine and the score (`docs/method.md`, the "How the score is built" card)
2. **After Tuesday, for the portfolio:** Q1 to Q5, Q8, Q9, then U3 to U8 and U11. Q10 (a real evaluation) only if the team changes its mind about grading. Later ideas: clustering, longevity, a multilingual model.

---

## Done (for the record)

- Real engine live, contract v4.7: "not asked" instead of 0.50, 11 families (`c566bab`)
- CI with gated deploys on Render and Vercel (`89be6a4`, `09c8e05`)
- How it's deployed (`fded00b`)
- Remote-engine states: wake-up, failure banner, offline demo, unreadable sentence, budget suggestions, contract v4.8 (`3665526`)
- Fast-typing crash fixed (`e76f7ab`)
- README for visitors, MIT licence, repo public (`1053bf3`)
- Decisions D2 to D5 in the app, Design screens 9, 10 and 11: example sentences, "Questionnaire", English-only lines, hint, ↓ keyboard path, "What I assumed" row (`afa77a8`)
- Readings list as one row per reading linked to its word, black hint box (`94870ae`)
- R1 to R3, R5, R8, R10 to R12: free-text answers used, evidence sentence on each card, GloVe against SBERT (notebook 05), `docs/method.md`, notebooks documented, engine commented, contract v4.9 (`aa52f98`)
- R4 and R6: weights justified with ML Scientist's test, score built signal by signal on the cards, pointer on underlined words, contract v4.10 (`7dba750`)
- Bottle pictures on the cards and the guessed season in "What I assumed", contract v4.11 (`35c4891`)
- No top 3 when nothing is understood, unique ids for repeated readings, length limits, demo script, cold start measured, contract v4.12 (`477b70a`)
- R13 stored profile ("Recent", import), B3 estimated-prices line, B5 the user's words in the summary and on the cards (`bdfae4b`)
- Documentation pass: README (what the app does, privacy, docs map, new screenshots), `docs/method.md` section 9, `docs/ui-spec.md` rewritten, `docs/api-contract.md` reading guide, `docs/deployment.md`, `data/`, `engine/`, `api/` and `engine/eval/` READMEs. One readings row per meaning again above the box ("evening date" showed "For the evening" twice since B9) (not committed yet)
