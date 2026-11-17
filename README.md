# Perfume recommender (NLP project, ING5, theme 6)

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

It runs on a **mock engine** (`web/src/api/mock.ts`) with fictional perfumes, so the UI can be
built before the real engine exists. To call the real API, copy `.env.example` to `.env`
and set `VITE_USE_MOCK=false`.

## UI

Stack: React 19, TypeScript, Vite, Tailwind v4, shadcn/ui (radix), Motion, recharts.
Interaction model from Bruce Liu's "Beyond Taking Turns" demos (`docs/ui-spec.md`): the engine
shows what it understood while you type, and asks for missing details inline instead of guessing.

| File | Role |
|------|------|
| `src/App.tsx` | The three states (typing, in between, results) and all the state |
| `src/hooks/useInterpret.ts` | Debounced + cancellable call to `/interpret` while typing |
| `src/components/Composer.tsx` | Text box with in-text highlights (mirror div technique) |
| `src/components/FeedforwardLine.tsx` | "You want …" line and its correction popover |
| `src/components/StatusChips.tsx` | Understood chips (removable, with score) and open blanks |
| `src/components/BlankMenu.tsx` | Options of one blank ("What kind of fresh?") |
| `src/questionnaire/` | Questionnaire data + the Refine panel |
| `src/results/Results.tsx` | Top 3 cards, Sharpen panel, radar |
| `src/api/` | API client + mock engine |

## UI status

- [x] Questionnaire: open text, multiple choice, single choice, Likert 1 to 5, guided yes/no, budget
- [x] Answers saved in the browser and exportable as JSON
- [x] Feedforward: intent line, in-text underlines, removable chips with similarity scores
- [x] Vague words flagged and clarified inline, missing details as blanks
- [x] Top 3 cards with explanation, matched notes and per-category bars
- [x] Sharpen panel: filling a blank re-ranks in place
- [x] Radar chart of the breakdown
- [ ] Switch to the real API (`api/` + `engine/`)
