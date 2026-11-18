# Feedforward: what Bruce Liu's demo does, and what we take

Source: demos.liubruce.me/intra-turn (Feedforward page). Read from the 4 recorded examples the
page replays (`replays/trip.json`, `code.json`, `poster.json`, `landlord.json`), 18/11/2026.
"Leaving Blanks" is left out: it fills gaps in an LLM answer, and our answer is a fixed top 3.

## The idea in one line

While you type, the AI lists the decisions it is about to make for you, each one already filled
with its best guess. You only act on the ones that are wrong. Nothing blocks the search.

## How one decision is described (their data model)

| Field | Example (trip) | Meaning |
|---|---|---|
| `quote` | "kids" | the word it comes from (underlined in the text). Absent for whole-request decisions |
| `ask` | "How old are they?" | the question shown on hover |
| `say` | "The kids are {}." | a sentence stating the decision, with the current value in `{}` |
| `options` | 3 / 6 / 9 / 12 / 15 | answers, each with a rich preview (map point, dates, colour swatch, font, image, text sample) |
| `ui` | `range` | how the options are drawn: list, map, dates, range, slider, swatches, fonts, layouts |
| `multi` | true | several answers allowed |
| `why` | scaffolding | why it asks: scaffolding (missing detail), disambiguation (vague word), interpretation, association, reference |
| `kind` | word | word (from a quote), goal (what you want back), context, voice, focus |

While typing, each decision gets live probabilities per option (`probs`, the top one is the
guess) and a "said" probability (how much the text already says it). A decision whose word
disappears from the text is dropped.

Each decision ends in one of 3 states, which is what the answer is told:
- said: "as their own words say"
- guess: "your default, they saw it and kept it"
- yours: "they chose this"

## Examples worth copying

- "Japan": which part? (map, several). "spring": early March, late March, April (dates)
- "kids": how old? (range), and what do they enjoy? (list with emoji)
- "clean modern font": 5 fonts drawn in their own typeface. "colors": colour swatches
- "clean" (poster): minimal and airy, modern geometric, crisp scientific, each with an image
- "pop of color": a pop of what? then which colour (two decisions on one word, later merged)
- "parents" (visit): when do they arrive? (dates)

## What it means for us (perfumes)

Our engine already computes the same thing: cosine similarities between a word and the dataset's
accords are exactly the "probabilities per option". The top one is the guess.

| Word | Ask | Say | Options (preview) | Why |
|---|---|---|---|---|
| fresh | What kind of fresh? | "Fresh means {citrus}." | citrus, aquatic, green, soapy, each with 3 notes | disambiguation |
| woody | Which woods? | "The woods are {cedar}." | cedar, sandalwood, vetiver, oud, notes as preview | interpretation |
| evening | What kind of evening? | "It's for {a date}." | a date, a party, a dinner (sets intensity) | scaffolding |
| girlfriend / her | What does she wear now? | "She likes {floral}." | the 9 families with examples | association |
| gift | For what occasion? | "It's a gift for {a birthday}." | birthday, anniversary, holidays | scaffolding |
| light / strong | How strong? | "It should be {light}." | skin scent to projecting (range) | interpretation |
| summer | Which season(s)? | "It's for {summer}." | 4 seasons, several allowed | scaffolding |
| around $150 | Price rule | "Ideally up to {$150}." | histogram + slider (done) | scaffolding |

Two things change compared with our current amber "?" words:
1. Always pre-filled. The vague word is not a question waiting for an answer. It shows the
   engine's guess (top similarity) as a sentence, and the user only corrects it.
2. A short "plan" list of decisions, each a `say` sentence with its state (said, guess, yours).
   This is the "Searching for..." line, split into decisions the user can change one by one.
