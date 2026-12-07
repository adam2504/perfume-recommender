# API contract: UI <-> engine (now v4.12)

**How to read this file:** the first sections describe the base contract (v4 to v4.3). Each later change
is appended at the bottom as its own section (v4.4 to v4.12), and **a later section wins** over an earlier
one. For example, "unanswered category: neutral 0.5" below was replaced by "not asked, left out" in v4.7.
The live API's own docs list every field: https://perfume-recommender-o2e3.onrender.com/docs. The
TypeScript types (`web/src/types.ts`) always match the latest version.

Project language: **English**. All values below are the reference dataset's values
(`data/perfumes.csv`, see `data/README.md`). The UI options use exactly these.

## Vocabulary (v4)

| Field | Values |
|---|---|
| families | `Citrus & Fresh`, `Aquatic`, `Floral`, `Fruity`, `Gourmand`, `Amber & Spicy`, `Woody`, `Aromatic`, `Leather & Smoky` |
| accords / notes | the 64 accords and 415 notes of the dataset (`accords_list`, `*_notes`) |
| seasons | `spring`, `summer`, `fall`, `winter` (the word "autumn" is read as `fall`) |
| occasion | `office`, `casual`, `evening`, `cozy winter` (dataset's `summer` occasion = the season) |
| intensity | `light`, `moderate`, `strong` (questionnaire Likert 1-2 / 3 / 4-5) |
| gender | `for women`, `for men`, `unisex` |
| budget | **US$ per 100 ml**. Perfumes without a price use their `price_tier` (budget < $80, mid-range $80-200, luxury > $200) |

`answers` gains `notesLiked`, `notesAvoided` (note names) and `gender`.
Reading types gain `note` (a dataset note, e.g. "bergamot") and `intensity` ("light", "strong").
`Recommendation` gains `priceTier`. "As a gift" is a reading of type `audience` (value `gift`), not an occasion.

The TypeScript mirror is `web/src/types.ts`, and a working fake is `web/src/api/mock.ts`.
Change all three together. Scores are floats in [0, 1]. A `span` is a character range
`[start, end)` inside `answers.description`.

## POST /interpret

Called while the user types (debounced 350 ms) and again when an answer changes.
Says what the engine understood (chips = "readings"), what it still needs (blanks),
and one sentence summarising the whole reading.

Request
```json
{
  "text": "Something fresh for summer, not too sweet, under $150",
  "answers": { "...": "same object as /recommend" },
  "removed": ["avoid:gourmand"]
}
```
- `answers`: so the engine does not ask again what the questionnaire already answers, and so an
  explicit answer beats what is read in the text (picked "winter" on the word "summer" -> winter).
- `removed`: reading ids the user removed from the search. Still returned (the UI strikes them
  through), but left out of `reading`.

Response
```json
{
  "reading": "a fresh scent, for summer, under $150, no sweet",
  "openQuestion": "what kind of fresh?",
  "chips": [
    { "id": "season:summer", "type": "season", "label": "summer", "value": "summer",
      "score": null, "source": "rule", "span": [20, 26], "word": "summer" },
    { "id": "avoid:gourmand", "type": "avoid", "label": "No gourmand", "value": "gourmand",
      "score": null, "source": "rule", "span": [28, 41], "word": "not too sweet" }
  ],
  "blanks": [
    { "id": "clarify:fresh", "key": "clarify", "label": "Kind of fresh", "word": "fresh", "span": [10, 15],
      "question": "What kind of fresh?",
      "options": [ { "label": "Citrus", "value": "citrus", "hint": "lemon, bergamot, grapefruit" } ] },
    { "id": "field:occasion", "key": "occasion", "label": "Occasion", "word": null, "span": null,
      "question": "Mostly for…", "options": [ { "label": "gift", "value": "gift" } ] }
  ]
}
```
- `reading`: built from a template, no LLM. The UI shows it as "Searching for <reading>".
  `/recommend` returns the same sentence as `profileSummary` ("Searched for: <reading>."), so both match.
- `chips[]` (readings): **read-only**, they explain, they do not ask. Each one with a `span` is
  drawn as an underlined word, hover shows `type · label · score`. The only action is "Remove from
  the search" (false positives). To change a reading, the user edits the text. Without `span` it only
  counts in `reading`.
  - `score`: cosine similarity between the text and the accord/note embedding. `null` for rule readings
    (season, budget, occasion, avoid). Call it "similarity", never "confidence".
  - `type`: accord | note | season | budget | avoid | occasion | audience | emotion
- `blanks` with `key: "clarify"`: a vague word the engine cannot rank on alone ("fresh", "warm").
  Drawn amber with "?". The answer is stored in `answers.clarifications[word]`.
- `blanks` with another `key` (no span): a questionnaire field still empty that would change the
  ranking. Drawn as a "+ occasion" token at the end of the text.
- `openQuestion`: the first vague-word question, shown after the reading.

### The 3 kinds of things drawn in the text box

| Seen as | Contract | Role | Interaction |
|---|---|---|---|
| Dotted underline ("woody") | `chips` with `span` | Explain what was understood | Hover: reading + score, "Remove" |
| Amber word with "?" ("fresh") | `blanks`, `key: "clarify"`, with `span` | Ask: vague word | Click: "What kind of fresh?" |
| Ghost "+ budget" token after the text | `blanks` without `span` | Ask: missing context | Click: short question |

UI limits: at most 2 amber words and 3 tokens at a time, tokens only after a 1 s typing pause.

### Season, occasion and budget live in the sentence (also when set from Refine)

The Refine questionnaire does not keep its own copy of these 3 fields. It shows what `/interpret`
read in the text (readings of type `season`, `occasion`, `budget`) and writes changes back into the
sentence (`web/src/lib/textFields.ts`): it replaces the phrase that holds the field, or appends one.
Phrases written by the UI, which the engine must read back:
`for spring and summer`, `for work`, `for every day`, `for the evening`, `for cozy days`, `under $150`, `no budget limit`.
So `answers.seasons`, `answers.occasion` and `answers.budgetMax` stay empty in normal use.

### Blank options carry the words to write: the text is the source of truth

Every blank option has an optional `text`. When the user picks it, the UI
edits the description, then calls `/interpret` again on the new text:

| Where the option is picked | Edit | Example |
|---|---|---|
| Vague-word blank ("What kind of fresh?") | **insert** before the word | "fresh" -> "aquatic fresh" |
| Missing-field blank ("+ occasion", Sharpen panel) | **append** to the sentence | "..., as a gift" |

So the engine must read back what it suggests: every `text` must be recognised by its own rules
(e.g. "aquatic" right before "fresh" = already clarified, "no budget limit" = budget answered).
Why: answers kept outside the text survived when the user wrote a new sentence, and the line
disagreed with the text. Options without `text` (e.g. "Skip") still go to `answers`.

## POST /recommend

Request
```json
{
  "answers": {
    "description": "A fresh gift for my girlfriend, not too sweet",
    "families": [], "emotions": [], "emotionText": "",
    "occasion": null, "seasons": [], "intensity": null, "longevity": null,
    "budgetMax": 80, "hasReference": null, "referencePerfume": "", "avoid": "",
    "clarifications": { "fresh": "citrus" }
  },
  "chips": { "kept": [ "...chips from /interpret the user did not remove..." ], "removed": ["accord:floral"] }
}
```
- `clarifications[word] = null` means "skip, let the engine decide".
- `clarifications.budgetMax = null` means the budget question was answered with "No limit".
- `chips.kept` = readings not removed by the user. An explicit answer in `answers` beats a kept reading.

Response
```json
{
  "profileSummary": "Searched for: a citrus gift scent, under $150, no sweet.",
  "catalogueSize": 255,
  "results": [
    {
      "id": "P042", "name": "…", "brand": "…", "family": "citrus", "price": 65,
      "score": 0.81,
      "breakdown": { "description": 0.74, "family": 1.0, "emotion": 0.6, "occasion": 1.0, "season": 0.5, "intensity": 0.75 },
      "matched": ["citrus", "bergamot"],
      "explanation": "Matches your wish for a citrus scent (bergamot, lemon, neroli). Nothing gourmand."
    }
  ],
  "blanks": [ { "id": "field:seasons", "key": "seasons", "label": "Season", "word": null, "span": null,
                "question": "Worn in…", "options": [ { "label": "summer", "value": "summer" } ] } ]
}
```
- `results`: max 3, sorted by `score` desc. Budget and `avoid` chips are hard filters, applied before ranking.
- `breakdown`: one affinity score per category. Feeds the bars and the radar (brief, requirement 6).
- `explanation`: built from the scores with templates (no LLM needed).
- Unanswered category: neutral 0.5, so skipping a question does not punish a perfume.

## Questions the team had at v4 (all answered since)
1. Final score weights: description 0.40, family 0.25, season, occasion and strength 0.10, emotion 0.05, justified in `docs/method.md` section 7.
2. Shared vocabulary: the dataset's labels, 11 families since v4.7.
3. Embedding model: all-MiniLM-L6-v2, English only (decision D4 in `ROADMAP.md`). Why: `docs/method.md`.
4. Vague words: only the offline demo asks "What kind of fresh?" (a hand-written list). The live engine reads "fresh" as the Fresh & Aquatic family and doesn't ask.


## Fuzzy budget (v4.1)

- "under $150" / "max $150" = **strict**: perfumes above are filtered out.
- "around $150", "ideally under $150", "~$150", "$150-ish" = **soft**: the budget reading has `soft: true`.
- Soft budget = fuzzy set "within budget". Membership `mu = 1` if price <= B, then linear down to 0 at
  `B * 1.25`. Final score `*= 0.5 + 0.5 * mu`. Perfumes without an exact price use their tier's typical
  price (budget $60, mid-range $140, luxury $300). Constants and parser: `web/src/lib/fuzzy.ts`
  (the Python engine must use the same values).
- `Recommendation.budgetFit` = mu. The UI shows "a bit over budget" when `budgetFit < 1`.
- Refine budget = slider over the real price histogram + Strict / Around switch, written into the sentence.

### v4.2: three strictness levels, edited from the sentence

| Words in the sentence | Level | Tolerance above the limit |
|---|---|---|
| "under $150", "max $150" | strict | 0 (filter) |
| "around $150", "ideally under $150", "~$150" | around | +25% |
| "loosely around $150" (third button in the UI) | loose | +50% |

Budget readings carry `tolerance` (0 / 0.25 / 0.5). Hovering the price words in the text box opens
the price rule card (histogram, slider, three strictness buttons), which rewrites those words.

### v4.3: decisions (Feedforward)

A reading can carry `decision`: what the engine is about to decide from that word, always filled
with its best guess (see `docs/feedforward-study.md`).

```json
"decision": {
  "key": "fresh", "ask": "What kind of fresh?", "say": "Fresh means {}.",
  "options": [ { "label": "Citrus", "value": "citrus", "hint": "lemon, bergamot", "score": 0.82 } ],
  "value": "citrus", "state": "guess"
}
```
- `options[].score`: how likely each option is. For vague words: cosine similarity between the word
  and the option. For accords ("woody" -> which notes): share of perfumes with that accord that
  contain the note, keeping only typical notes (at least 1.5x more frequent than overall).
- `value`: the top option (guess), the user's choice (yours) or what the text already says (said).
- The user's choice comes back in `answers.clarifications[key]`. It is dropped when the word leaves the text.
- Vague words are no longer blanks: they are decisions with a guess, so nothing blocks the search.
- Current decisions: vague words (fresh, warm, elegant), accords (which notes), "evening" (date,
  party, dinner, which sets a default strength), strength words (light, moderate, strong).

### v4.4: fuzzy strength and longevity ranges

- `answers.intensity` and `answers.longevity` are ranges of level indices `[lo, hi]`
  (intensity: light, moderate, strong. longevity: short, moderate, long), or null.
- Intensity lives in the sentence: "light", "light to moderate", "any strength" (`web/src/lib/levels.ts`).
- Fit per level: 1 inside the range, 0.5 next to it, 0 further. The "intensity" category score
  ("Strength & wear") is the mean of the intensity fit and the longevity fit when both are asked.
- Longevity is an estimate (see `data/README.md`).

### v4.5: must / nice / not needed (fuzzy UI 3-position toggle). Supersedes v4.4 ranges.

- `answers.intensity` and `answers.longevity` are back to Likert 1-5 (or null), mapped to the 3
  levels (1-2 low, 3 middle, 4-5 high). Scoring stays graded: 1 same level, 0.5 next level.
  Longevity is still an estimate (see `data/README.md`).
- `answers.families` is replaced by `answers.familyPrefs`: `{ "Woody": "must", "Floral": "nice" }`.
  Absent family = not needed.
- Accord and note readings carry `importance`: `must` when the word is preceded by
  "definitely / absolutely / really / must (be|have)", else `nice`. The UI writes "definitely".
- Scoring: each must-have (accord in the top 5, note, or family) that a perfume lacks multiplies
  its score by 0.6. Nice-to-have keeps the normal weight. Not needed = removed from the search.

### v4.6: the toggle follows the demo at 18 s. Supersedes the v4.5 importance rules.

- A plain word is a must-have (the switch is on). The middle stop means nice-to-have, written as
  "ideally <word>" (also read: maybe, perhaps, a bit of, a touch of, slightly, if possible).
  Off = not needed = removed from the search.
- Scoring: a nice-to-have accord or note counts half (weight 0.5 in the accord and note means),
  a nice-to-have family scales the family score by 0.75. The 0.6 must-have penalty is gone.
- Chip ids are stable: `<kind>:<value>` (plus `:2`, `:3` for repeats), not the text position, so
  a rewrite of the sentence around a word keeps its card open.

### v4.7: "not asked" categories, and the 11 families
- `breakdown` values are `number | null`. `null` means the user did not ask about that category:
  it is left out of the score (weighted mean over the asked categories only), so the app shows
  "not asked" instead of a bar. Before, the engine sent 0.5, which read as "half a match".
- `familyPrefs` keys are the engine's 11 families (`Citrus`, `Fresh & Aquatic`, `Aromatic & Green`,
  `Floral`, `Fruity`, `Sweet & Gourmand`, `Spicy`, `Amber & Resins`, `Woods & Mosses`,
  `Musky & Powdery`, `Leather & Smoky`). The engine still accepts the 9 old names.

### v4.8: readings switched off reach the live engine, and suggestions when fewer than 3 fit
- `POST /recommend` reads `chips.removed`: the readings the user switched off. The live engine
  re-reads the sentence without them. Before, the API dropped `chips`, so a word switched off in the
  app still counted. `chips.kept` is still sent, for the offline mock only.
- The response has `relaxations: Relaxation[]`. Empty when 3 perfumes fit. When fewer fit, each item
  is one way to get more results, already checked by re-running the search with it:
  `{ field: "budgetMax", value: { max, level } | null, label, found }`.
  - Only the budget appears for now: it is the only hard filter that can leave fewer than 3
    (an avoided note becomes a penalty instead when it would).
  - `field` and `value` use the Refine format, so the app applies one like a Refine change
    (`value: null` removes the budget from the sentence), then searches again.
  - `found` = how many perfumes pass the filters with that change. "Remove the budget limit" is last.
- The offline mock sends `relaxations: []`.

### v4.9: semantic evidence on each result, and the free-text answers are used
- Each result has `evidence: { sentence, cosine } | null`: the sentence of the perfume's description
  closest to the user's text, and its raw cosine similarity (before the 0-to-1 rescaling used in the
  score). `null` when the description signal was not used (fewer than 2 words). The app quotes it on
  the card (brief, requirement 6: show how the results are obtained).
- The engine now reads the 4 free-text answers that it ignored before (no field changes):
  - `emotionText` → the closest of the 8 emotions (SBERT, compared with one sentence per emotion,
    threshold 0.33), added to `emotions`.
  - `avoid` → every accord or note named in it is avoided ("too sweet, vanilla"), with the same
    lexicon and SBERT matching as the description.
  - `referencePerfume` (unless `hasReference` is `false`) → if it names one of the 255 perfumes, a
    part of the scent signal: cosine similarity between its accord profile and each perfume's. The
    reference itself is not recommended. A name we do not have adds nothing.
- `profileSummary` mentions them ("feeling confident", "like Boss Bottled", "no citrus").
- The offline mock does not send `evidence` and ignores these answers.

### v4.10: how the score is built, signal by signal
- Each result has `contributions`: the points each signal adds to the score, with the same keys as
  `breakdown` (`null` = not asked). Points = coverage score × the signal's share of the asked weights
  (its weight divided by the sum of the weights of the asked signals). They add up to the score
  before penalties.
- Each result has `adjustments`: the penalties applied after that, as `{ reason, factor }`, with
  `reason` one of `budget` (a bit over a soft budget), `gender` (made for the other gender, 0.7) and
  `avoid` (contains an avoided scent that could not be filtered out, 0.5). Empty when there is none.
  `score` = sum of `contributions` × every `factor` (up to rounding).
- The response has `weights`: the engine's weights (`WEIGHTS`), so the app can say which share each
  signal has.
- The offline mock computes the same three fields with the same formula.

### v4.11: a picture of each perfume
- Each result has `image`: the URL of the perfume's bottle picture on Fragrantica's image server
  (`fimgs.net`, the `image_url` column of the dataset), or `null`. The app shows it from there, the
  pictures are not copied into the repo. All 255 links answered on 7 Dec 2026.
- The offline mock sends the same URL (`image` in `web/src/data/catalogue.json`).

### v4.12: no top 3 when nothing is understood, unique ids for repeats, length limits
- The response has `notUnderstood`: `null`, `"unreadable"` or `"onlyLimits"`. When it is not null,
  `results` and `relaxations` are empty.
  - `"unreadable"`: no reading and no questionnaire wish, and the sentence is far from every description
    (best cosine under 0.45). "asdf qwerty" used to get a top 3 with the first at 1.00.
  - `"onlyLimits"`: only things to avoid, a budget or a gender ("I hate vanilla"). Every perfume would
    score 0.
- The request accepts `anyway: true` ("Show the closest anyway"): rank regardless.
- Repeated readings get unique ids, as v4.6 already said: `season:spring`, `season:spring:2`. Switching
  off a reading (`removed`) also switches off its repeats.
- Length limits, answered with 422: the sentence (`description`, `text`) 1,000 characters, each
  free-text answer 300, each list 100 items of 100 characters. The app's inputs have the same limits.

### Text changes after v4.12 (no change to the shapes)
- `profileSummary` and `explanation` quote the user's own words for things to avoid: "not too sweet"
  instead of "no sweet". Each explanation says what that means for the perfume ("it has no sweet accord",
  "sweet is only a light touch here", or "…so it was ranked lower").
- The app keeps the last 5 searches in the browser ("Recent"). Nothing new is sent to the API.
