# UI spec

Inspired by Bruce Liu, "Beyond Taking Turns" (demos.liubruce.me/intra-turn).
We take the two interaction patterns, not the look. Screens were drawn by Design (`design_sheet.pen`,
outside this repo). This page describes the interface as built on 7 Dec 2026.

## The three states, on one page

1. **Start:** a headline, the text box centred, 3 example sentences (one click fills the box) and an
   "English only" line. "Questionnaire" under the box opens the full questionnaire.
2. **Typing:** the words the engine understood are underlined, and one row per reading sits above the
   box. Missing details show as "+ budget", "+ occasion" tokens after the text.
3. **Results:** the box moves to the top, then the title, the summary, "What I assumed", the top 3 and a
   radar. Typing in the box again goes back to state 2 with the text kept.

## Pattern 1: feedforward on the words themselves

- While the user types, the words the engine understood are underlined inside the text box. A click
  (pointer cursor) or hover opens a small card: how it was read ("Season · summer · rule" or "Scent family ·
  woody · similarity 0.82") and "Remove from the search" for false positives. Removed words are struck
  through. To change a reading, the user edits the text.
- One row per reading above the box, linked to its word: hovering a row tints its word. A season guessed
  from the whole sentence has no word, so its row says "engine guess".
- A hint box explains the underlines on each visit, until "Got it". The down arrow walks through the
  readings, Enter opens a card, Esc goes back.
- "Engine details" lists the same readings with every score, for keyboard and touch users and for the demo.

## Pattern 2: leaving blanks

- Missing fields appear as "+ occasion" tokens. "Show top 3 now" never blocks the user: blanks stay
  editable on the results screen.
- Only the offline demo asks about vague words ("What kind of fresh?", drawn amber with a "?"). The live
  engine reads "fresh" as a family and doesn't ask.

## Results

- **Title and summary:** "Your top 3", then "Searched for: …", in the user's own words for things to avoid
  ("not too sweet"). With a budget, a line names the results without an exact price and says their
  budget check uses a typical price for their range.
- **"What I assumed":** every reading and open detail as a token that opens the same card as in the text
  box. A choice re-ranks in place. When the questionnaire changes after a search, "Your search changed"
  offers "Update results".
- **#1 card (large):** bottle picture, name, brand, price ("about $60" with "price is an estimate" when
  there's no exact price), the matched words, an explanation, the closest sentence of the perfume's
  description with its cosine similarity, and **"How the score is built"**: a stacked bar, then per
  category coverage × share of the weights = points, the penalties, and the score.
- **#2 and #3 (small):** the same information, shorter, with a "Points" bar.
- **Radar:** "Coverage score by category" for the three perfumes, only on the categories asked.
- **Fewer than 3 fit:** the engine suggests a looser budget, and says how many perfumes it brings back.
- **Nothing understood:** no cards. "I couldn't tell what you're looking for" (nothing understood) or
  "I know what to avoid, but not what you'd like" (only things to avoid), with example sentences and
  "Show the closest anyway".

## Around the app

- **"Recent"** in the header: the last 5 searches, kept in the browser only. A click puts the sentence,
  the questionnaire and the switched-off readings back and searches again.
- **Questionnaire:** "Export answers (JSON)" and "Import answers".
- **Remote engine states:** "Waking up the engine…" after 3 s, "Still waking up" after 8 s, a failure
  banner after 120 s with "Try again" and the offline demo (an "Offline demo" tag then stays in the
  header).
- **Limits:** the text box stops at 1,000 characters, free-text answers at 300.

## Required by the brief (requirement 6)

- Profile summary: done
- Per-category scores: done (bars, and points per category on the #1 card)
- Ranked top 3: done
- Radar chart: done
- How the results are obtained: done (evidence sentence, "How the score is built")

Contract: `docs/api-contract.md`.
