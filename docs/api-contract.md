# API contract: UI <-> engine (v2)

The TypeScript mirror is `web/src/types.ts`, and a working fake is `web/src/api/mock.ts`.
Change all three together. Scores are floats in [0, 1]. A `span` is a character range
`[start, end)` inside `answers.description`.

## POST /interpret

Called while the user types (debounced 350 ms) and again when an answer changes.
Says what the engine understood (chips), what it still needs (blanks), and one intent sentence.

Request
```json
{ "text": "A fresh gift for my girlfriend, not too sweet", "answers": { "...": "same object as /recommend" } }
```
`answers` is sent so the engine does not ask again what the questionnaire already answers.

Response
```json
{
  "intent": {
    "text": "a fresh gift scent for her",
    "openQuestion": "what kind of fresh?",
    "alternatives": [
      { "label": "something for the evening", "patch": { "occasion": "evening / date" } }
    ]
  },
  "chips": [
    { "id": "avoid:gourmand", "type": "avoid", "label": "No gourmand", "value": "gourmand",
      "score": null, "source": "rule", "span": [31, 44] },
    { "id": "audience:For her", "type": "audience", "label": "For her", "value": "For her",
      "score": null, "source": "rule", "span": [20, 30] }
  ],
  "blanks": [
    { "id": "clarify:fresh", "key": "clarify", "label": "Kind of fresh", "word": "fresh", "span": [2, 7],
      "question": "What kind of fresh?",
      "options": [
        { "label": "Citrus", "value": "citrus", "hint": "lemon, bergamot, grapefruit" },
        { "label": "Aquatic", "value": "aquatic", "hint": "sea breeze, salt, ozone" }
      ] },
    { "id": "field:budgetMax", "key": "budgetMax", "label": "Budget", "word": null, "span": null,
      "question": "Budget up to…", "options": [ { "label": "≤ 80 €", "value": 80 }, { "label": "No limit", "value": null } ] }
  ]
}
```
- `chips[].type`: accord | note | season | budget | avoid | occasion | audience | emotion
- `chips[].score`: cosine similarity between the text and the accord/note embedding. `null` for rule chips.
- `chips[].span`: where the chip was found, so the UI can underline the word. `null` if not from the text.
- `blanks` with `key: "clarify"`: a vague word the engine cannot rank on alone ("fresh", "warm").
  The UI highlights `span` and asks `question`. The answer is stored in `answers.clarifications[word]`.
- `blanks` with another `key`: a questionnaire field that is still empty and would change the ranking.
- `intent.alternatives[].patch`: applied to `answers` when the user picks that reading.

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

Response
```json
{
  "profileSummary": "You want citrus scents, for gift, nothing gourmand, under 80 €.",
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
