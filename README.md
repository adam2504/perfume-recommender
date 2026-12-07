# Perfume recommender: describe it, get your top 3

[![CI](https://github.com/adam2504/perfume-recommender/actions/workflows/ci.yml/badge.svg)](https://github.com/adam2504/perfume-recommender/actions/workflows/ci.yml)

Describe the perfume you want in your own words, for example *"a fresh citrus perfume for summer, not too sweet, around $120"*. A semantic engine reads the sentence, shows what it understood while you type, and returns the 3 closest perfumes out of 255, each with its scores and a written explanation.

**Live demo:** https://perfume-recommender-jade.vercel.app
(the free server sleeps after 15 idle minutes, so the first search can take about a minute and a half)

**English only:** the sentence model and the word lists are English, so describe the perfume in English. A French sentence gets an unreliable top 3.

**Prices:** 73 of the 255 perfumes have no exact price. Their price is estimated from their price range (budget, mid-range, luxury) and shown as an estimate.

NLP group project, ECE Paris, ING5 Data & AI, theme 6: semantic analysis and contextual recommendation.

| While you type | Results |
|---|---|
| ![The engine underlines what it understood while you type](docs/images/typing.png) | ![Top 3 with per-category scores and explanations](docs/images/results.png) |

## How it works

**1. Reading the sentence (`/interpret`, after each typing pause)**
- **Rules** find what has a fixed form: budgets ("under $80", "around $150"), negations ("not too sweet", "no oud" become things to avoid), seasons, occasions and strength words.
- **Embeddings** catch words that are in no list. Each word is turned into a vector with [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and compared by **cosine similarity** with the dataset's 64 accords and 412 notes. "honeyed" finds honey, "chocolatey" finds chocolate.
- **Indirect seasons:** "snow outside, by the fire" is compared with season phrases and reads as winter. Below a similarity of 0.25, no season is guessed.
- Every reading is underlined in the text box, with its source and score on hover, and can be changed or switched off.

**2. Ranking (`/recommend`)**
- **Description similarity:** the sentence is compared with each of the 1,775 sentences of the perfume descriptions, and a perfume keeps its best sentence. Three ways of using the descriptions were compared and graded before choosing this one (`engine/notebooks/02_description_ranking.ipynb`).
- **Other signals,** only for what the user asked: family and notes, season, occasion, strength, mood.
- **Score:** a weighted mean of the asked signals only (description 0.40, family 0.25, season, occasion and strength 0.10 each, mood 0.05). A category nobody asked about is left out, and the app shows it as "not asked".
- **Filters:** a strict budget and avoided notes remove perfumes. When fewer than 3 are left, the engine suggests a looser budget and checks that it brings perfumes back.
- **Explanations** are built from the scores with templates. No LLM is involved, and nothing is trained on the 255 perfumes.

**3. Serving it**

```mermaid
flowchart LR
    U[Browser] -->|loads the app| V[Vercel: React app]
    U -->|POST /interpret, POST /recommend| R
    subgraph R[Render: Docker container]
        A[FastAPI] --> E[Engine: MiniLM + rules + scoring]
    end
```

Every push to `main` runs the tests and the web build on GitHub Actions. Render and Vercel only deploy a commit once both pass. Details, measurements and the problems met on the way: [`docs/deployment.md`](docs/deployment.md).

## What was measured

- **Description strategy:** 3 versions, graded blind by one person on 10 test sentences (0 to 2 per perfume). Mean grades: 0.73, **0.93 (kept)** and 0.87 out of 2. Small sample: the same sentences chose the version.
- **Season guess:** 3 of 12 indirect phrases found, 0 seasons invented on 8 neutral ones, with a threshold chosen on those phrases. A weak signal, so it only counts 0.10.
- **SBERT against classic word embeddings (GloVe):** 7 of 10 everyday scent words matched to the right accord, against 1 of 10. Level on the season phrases (12 and 11 right answers out of 20). Why SBERT and cosine similarity: [`docs/method.md`](docs/method.md).
- **Weights:** chosen by design, then tested on the 10 graded sentences. A description share from 0.2 to 0.5 makes no measurable difference (mean grades 1.39 to 1.52 out of 2), so 0.40 is kept. Switching the scent signals off drops it to 1.05. Evaluation was the hardest part of the project: [`docs/method.md`](docs/method.md), sections 7 and 8, and `engine/eval/weights_probe.py`.
- **Speed:** about 30 ms per ranking locally, about 0.5 s online on Render's free plan.
- **Tests:** 18 automated tests on the engine and the API, run on every push.

## Stack

| Part | Tools |
|---|---|
| Engine | Python, sentence-transformers (all-MiniLM-L6-v2), NumPy, pandas |
| API | FastAPI, pydantic, Docker (CPU-only PyTorch) |
| App | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui, Motion, Recharts |
| Hosting and CI | Render, Vercel, GitHub Actions |

## Repository

| Folder | What |
|---|---|
| `engine/` | The engine (`perfume_engine.py`), its notebooks, evaluation files and tests |
| `api/` | FastAPI server around the engine, and its tests |
| `web/` | The React app. `src/api/mock.ts` is a simpler offline engine used as a fallback |
| `data/` | The reference dataset and the notebook that builds it |
| `docs/` | API contract, deployment, UI notes |

## Run it locally

```bash
# API, from the repo root (Python 3.12)
python -m venv .venv && source .venv/bin/activate
pip install torch --index-url https://download.pytorch.org/whl/cpu && pip install -r requirements.txt
uvicorn api.main:app --port 8000          # docs at http://localhost:8000/docs

# App, in another terminal
cd web && npm ci
echo "VITE_USE_MOCK=false" > .env.local    # use the local API instead of the offline engine
npm run dev                                # http://localhost:5173

# Tests
python -m pytest engine/tests api/tests -q
```

Or the API with Docker: `docker build -t perfume-api . && docker run -p 8000:8000 perfume-api`.

## Team and credits

- **Adam Jouini** ([@adam2504](https://github.com/adam2504))
- **Valentine Mellone** ([@valentinemellone04](https://github.com/valentinemellone04)): the reference dataset, the US price survey and the first questionnaire
- **Marwan** ([@Marwan-bkr](https://github.com/Marwan-bkr))

**Data:** perfume descriptions, accords and notes from the Hugging Face dataset [MrBob23/perfume-description](https://huggingface.co/datasets/MrBob23/perfume-description), scraped from Fragrantica, licence CC-BY-4.0. Prices collected by Valentine. Bottle pictures are Fragrantica's, shown from Fragrantica's image server and not stored in this repo. Details in [`data/README.md`](data/README.md).

**Interface ideas:** showing what the AI understood while you type comes from Bruce Liu's "Beyond Taking Turns" interaction demos (see `docs/feedforward-study.md`).

## Licence

Code: [MIT](LICENSE). Data: CC-BY-4.0, from the source above.
