# Demo script (about 6 to 7 minutes)

Live site: https://perfume-recommender-jade.vercel.app

The top 3s below come from the engine on 7 Dec. Rehearse once on the live site before the demo:
if a perfume changed, the story stays the same, only the names move.

## Before the demo

- **Open the site 5 minutes early** and run one search. On the free plan the server sleeps after
  15 minutes without traffic, and the first search after that waits for it to wake up (measured in
  `docs/deployment.md`, "Cold start"). Keep the tab open during the talk.
- If the server never answers, the app offers the offline demo. Its perfumes and scores differ from
  the real engine, so say so if it is used.
- Clear the box with "New search" between steps.

## 1. The brief's own example (1 min)

The grader knows this one: it's the example of page 15 of the brief, in English.

> I'm looking for an elegant, fresh, slightly woody perfume for everyday office wear, with subtle floral notes.

- While typing, point at the underlined words: the app reads "fresh", "woody", "floral" and "everyday"
  before any search (feedforward).
- Top 3 on 7 Dec: Valaya (Parfums de Marly), Retrospect, Blanche (Byredo), all around 0.87.
- Open "How the score is built" on the first card: each signal's coverage times its share of the
  weights gives its points, and the points add up to the score.
- Show the closest sentence of the description and its cosine: that's the semantic part (SBERT).

## 2. Budget and a negation (1 min)

> Fresh citrus for summer, not too sweet, around $120

- "not too sweet" is read as something to avoid, not as a wish for sweet. The summary keeps the user's
  words, and each card says what they mean for that perfume ("Not too sweet": it has no sweet accord).
- "around $120" is a soft budget: a perfume a bit over it loses some points instead of disappearing.
- Top 3 on 7 Dec: Hawas for Him (Rasasi), Legend Spirit (Montblanc, $112), Citrus Ginger (Dossier).
- Point at "price is an estimate" on a card without an exact price, and at the line under the summary:
  for those perfumes, the budget check uses a typical price for their range.

## 3. A season that is never named (1 min)

> Snow outside, I'm reading by the fire

- No season word in the sentence, yet the summary says "for winter": the season is guessed from the
  meaning of the sentence (cosine with each season's description), and marked "engine guess".
- Top 3 on 7 Dec: Stronger With You Intensely (Armani), Tilia (Marc-Antoine Barrois), Spicebomb
  (Viktor&Rolf).

## 4. The questionnaire (1 min)

Open "Questionnaire" next to the box after a search.

- Fill a free-text answer: the feeling ("like a cashmere sweater"), things to avoid ("no oud"), or a
  perfume you love. Then "Update results": the ranking changes, and the summary shows the new readings.
- Point out that the questionnaire and the sentence feed the same profile: either one is enough.

## 5. When the app doesn't understand (30 s)

> asdf qwerty

- No top 3: "I couldn't tell what you're looking for." Before, the engine always ranked 3 perfumes,
  the first at 100 %, because scores are rescaled over the catalogue. A rank is not a confidence.
- "Show the closest anyway" ranks on request.
- Optional: "I hate vanilla" says "I know what to avoid, but not what you'd like".

## 6. The stored profile (15 s)

- Open "Recent" in the header: the last 5 searches, kept in this browser only (what was typed, the
  questionnaire, what the engine understood, the top 3). Click the first one: it comes back and runs again.
- That's the brief's "stored profile". "Export answers (JSON)" and "Import answers" in the questionnaire
  are the structured format.

## Sentences to avoid

- **A negation alone** ("I hate vanilla") as a main example: there is nothing to rank, so it only
  shows the message of step 5.
- **Non-English sentences**: the model and the word lists are English only.
- **Brand or perfume names in the sentence**: the reference perfume belongs in the questionnaire.

## Backup sentences

| Sentence | What it shows |
|---|---|
| A warm woody perfume for an evening date, no oud | occasion + avoid, top 3 on 7 Dec: Mystic Leather Nights, Boss Bottled, Black Orchid |
| Something warm and cozy for winter evenings by the fire, not too sweet | season + mood + negation |
| A woody perfume for my dad as a gift, under $100 | gift reading and a hard budget |
