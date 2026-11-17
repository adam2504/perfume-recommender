# UI spec

Inspired by Bruce Liu, "Beyond Taking Turns" (demos.liubruce.me/intra-turn).
We take the two interaction patterns, not the look.

## Pattern 1: Feedforward on the words themselves
While the user types, the words the engine understood are underlined inside the text box.
Hover one: a small read-only card shows how it was read ("Season · summer · rule" or
"Scent family · woody · similarity 0.82") and "Remove from the search" for false positives.
Removed words are struck through. To change a reading, the user edits the text.
Above the box, a read-only line summarises the whole reading: "Searching for a fresh scent,
for summer, under 80 €, no gourmand". No chip row: each thing is said once, where you act on it.
"Engine details" lists the same readings for keyboard/touch users and for the demo (all scores).

Our output is always the top 3, so unlike the demo there is no "what do you want back" choice.

## Pattern 2: Leaving blanks
Vague words ("fresh") are drawn amber with a "?": the engine asks "What kind of fresh?" instead
of guessing. Missing fields appear as "+ occasion" tokens after the text. The full questionnaire
stays in "Refine" (the brief requires it). After the first results, open questions move to the
"Sharpen these results" panel: filling one re-ranks in place.

## Required by the brief (requirement 6)
- Profile summary: done
- Per-category scores: done (CSS bars)
- Ranked top 3: done
- Radar chart: done

Contract: `docs/api-contract.md`.
