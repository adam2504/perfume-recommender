# UI spec

Inspired by Bruce Liu, "Beyond Taking Turns" (demos.liubruce.me/intra-turn).
We take the two interaction patterns, not the look.

## Pattern 1: Feedforward on the description box
While the user types, show what the engine understood as chips, before they search.

    "something fresh for summer, not too sweet, under 80€"
    [🍋 citrus 0.82] [🌊 aquatic 0.74] [☀️ summer] [🚫 gourmand] [≤ 80 €]

- ✕ on a chip removes it. Removed chip ids go into `chips.removed` in `/recommend`.
- Rule chips (season, budget, avoid) come from regex/keywords. Accord chips come from embedding similarity.
- This makes the semantic analysis visible in the demo, which the grading asks for.

## Pattern 2: Leaving blanks
The full questionnaire stays (the brief requires it). After the first results, questions the user
skipped show up inline as blanks: "Worn in ___". Filling one re-calls `/recommend` and the
ranking updates in place.

## Required by the brief (requirement 6)
- Profile summary: done
- Per-category scores: done (CSS bars)
- Ranked top 3: done
- Radar chart: done

Contract: `docs/api-contract.md`.
