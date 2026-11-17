# API contract: UI <-> engine (v3.1)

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
  "text": "Something fresh for summer, not too sweet, under 80€",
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
  "reading": "a fresh scent, for summer, under 80 €, no gourmand",
  "openQuestion": "what kind of fresh?",
  "chips": [
    { "id": "season:summer", "type": "season", "label": "summer", "value": "summer",
      "score": null, "source": "rule", "span": [20, 26], "word": "summer",
      "key": "seasons", "options": [ { "label": "spring", "value": "spring" }, { "label": "summer", "value": "summer" } ] },
    { "id": "avoid:gourmand", "type": "avoid", "label": "No gourmand", "value": "gourmand",
      "score": null, "source": "rule", "span": [28, 41], "word": "not too sweet", "key": null, "options": [] }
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
- `chips[]` (readings): each one with a `span` is drawn as an underlined word. Hover/click shows
  `label`, `score`, `options`. Without `span` it only counts in `reading`.
  - `score`: cosine similarity between the text and the accord/note embedding. `null` for rule readings.
  - `key` + `options`: how to change the reading. Picking an option is applied exactly like
    answering a blank with this `key`. `key: null` / no options = it can only be removed.
  - `type`: accord | note | season | budget | avoid | occasion | audience | emotion
- `blanks` with `key: "clarify"`: a vague word the engine cannot rank on alone ("fresh", "warm").
  Drawn amber with "?". The answer is stored in `answers.clarifications[word]`.
- `blanks` with another `key` (no span): a questionnaire field still empty that would change the
  ranking. Drawn as a "+ occasion" token at the end of the text.
- `openQuestion`: the first vague-word question, shown after the reading.

### Options carry the words to write: the text is the source of truth

Every option (of a reading or a blank) has an optional `text`. When the user picks it, the UI
edits the description, then calls `/interpret` again on the new text:

| Where the option is picked | Edit | Example |
|---|---|---|
| Popover of an understood word | **replace** the word | "for summer" -> "for winter" |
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
  "profileSummary": "Searched for: a citrus gift scent, under 80 €, no gourmand.",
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

## Open questions for the team
1. Final score weights (mock: 0.4 description, 0.15 family, 0.15 emotion, 0.1 occasion, 0.1 season, 0.1 intensity). Justify in the report.
2. Shared vocabulary for families, occasions, seasons (UI options must equal dataset labels).
3. Embedding model choice (multilingual if users type in French).
4. Vague words list and their options: hand-written (mock) or derived from the dataset (e.g. cluster accords)?
