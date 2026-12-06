# Perfume recommender (NLP project, ING5, theme 6)

[![CI](https://github.com/adam2504/perfume-recommender/actions/workflows/ci.yml/badge.svg)](https://github.com/adam2504/perfume-recommender/actions/workflows/ci.yml)

Users describe the perfume they want in free text and answer a questionnaire.
A semantic engine (embeddings + cosine similarity + scoring) compares that to ~255 reference
perfumes and returns the top 3, with per-category scores and an explanation.

## Layout

| Folder    | What                                          | Owner           |
|-----------|-----------------------------------------------|-----------------|
| `web/`    | React + TypeScript UI (Vite)                  | Adam            |
| `api/`    | FastAPI server wrapping the engine            | Adam (later)    |
| `engine/` | Embeddings, similarity, scoring, explanations | engine teammate |
| `data/`   | Reference perfume dataset                     | dataset teammate |
| `docs/`   | API contract and UI spec                      | everyone        |

## Run the UI

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

It runs on a **mock engine** (`web/src/api/mock.ts`) on the **real dataset** (255 perfumes,
`data/perfumes.csv` by Valentine, copied to `web/src/data/catalogue.json` by
`python3 scripts/build_catalogue.py`). Its "NLP" is keyword matching on the dataset's 64 accords and
415 notes, with fake similarity scores, so the UI can be
built before the real engine exists. To call the real API, copy `.env.example` to `.env`
and set `VITE_USE_MOCK=false`.

## UI

Stack: React 19, TypeScript, Vite, Tailwind v4, shadcn/ui (radix), Motion, recharts.
Interaction model from Bruce Liu's "Beyond Taking Turns" demos (`docs/ui-spec.md`): the engine
shows what it understood while you type, and asks for missing details inline instead of guessing.
Each thing is said once, where you act on it. In the text box: underlined words explain what the
engine understood (hover = reading + similarity), amber words and "+ budget" tokens ask for what is
missing. The "Searching for…" line summarises, results show the outcome.

| File | Role |
|------|------|
| `src/App.tsx` | The three states (typing, in between, results) and all the state |
| `src/hooks/useInterpret.ts` | Debounced + cancellable call to `/interpret` while typing |
| `src/components/Composer.tsx` | Text box: underlined words, hover/click popover, "+ budget" tokens (mirror div technique) |
| `src/components/FeedforwardLine.tsx` | Read-only "Searching for …" line |
| `src/components/ReadingMenu.tsx` | Hover card of an understood word: reading + score (read-only), remove |
| `src/components/BlankMenu.tsx` | Popover of an open question ("What kind of fresh?") |
| `src/components/EngineDetails.tsx` | Same readings as a list: keyboard/touch access, all scores at once |
| `src/questionnaire/` | Questionnaire data + the Refine panel |
| `src/results/Results.tsx` | Top 3 cards, Sharpen panel, radar |
| `src/api/` | API client + mock engine |

## UI status

- [x] Questionnaire: open text, multiple choice, single choice, Likert 1 to 5, guided yes/no, budget
- [x] Answers saved in the browser and exportable as JSON
- [x] Feedforward: "Searching for…" line, underlined words with a read-only hover card (reading, similarity)
- [x] Vague words flagged and clarified inline, missing details as blanks
- [x] Top 3 cards with explanation, matched notes and per-category bars
- [x] Sharpen panel: filling a blank re-ranks in place
- [x] Searches run only on request: typing after a search goes back to the start layout (text kept),
  Refine changes show "Update results", "New search" empties everything
- [x] Radar chart of the breakdown
- [ ] Switch to the real API (`api/` + `engine/`)
