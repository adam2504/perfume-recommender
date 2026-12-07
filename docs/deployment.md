# How it's deployed

The interface and the engine run as two separate online services. Every change is tested automatically before it goes live.

- **Interface:** https://perfume-recommender-jade.vercel.app
- **API:** https://perfume-recommender-o2e3.onrender.com (interactive docs at `/docs`)

All numbers below were measured by us between 2 and 7 Dec 2026 unless marked otherwise.

## 1. Architecture

```mermaid
flowchart LR
    U[User's browser] -->|loads the app once| V["Vercel<br/>static React app<br/>(HTML, JS, CSS)"]
    U -->|"POST /interpret<br/>after each typing pause"| R
    U -->|"POST /recommend<br/>on 'Find my perfume'"| R
    subgraph R["Render: one Docker container"]
        A["FastAPI<br/>validation, logging, CORS"] --> E["Engine<br/>MiniLM + rules + scoring"]
        E --> D[("255 perfumes<br/>+ 1,775 pre-computed<br/>sentence vectors")]
    end
```

**Two calls, two speed targets**
- **`/interpret`** reads the sentence while the user types. The app calls it after each 350 ms pause, often 10 to 20 times per search, so it must be fast.
- **`/recommend`** ranks the 255 perfumes. It's called once per search, so it can be slower.

**Why two services, not one**
- The interface is static files: anything can serve them, for free, from a CDN (a network of servers close to users).
- The engine needs Python and PyTorch, which only a server can run.
- Splitting them lets each run where it fits.

## 2. The API (FastAPI)

| Choice | Why |
|---|---|
| **FastAPI** | Python, like the engine, so no translation layer. It validates requests from type hints and generates interactive docs (`/docs`) for free. |
| **Pydantic request models** | A malformed request (e.g. an empty sentence) is refused with **422** before it reaches the engine, instead of crashing it with a 500. |
| **Length limits** on every field | The API is public, so a huge text could tie up the small server. The sentence is capped at 1,000 characters (the model reads about 256 tokens anyway), each free-text answer at 300, each list at 100 items. Over the limit: 422. The app's boxes stop at the same lengths. |
| **Engine loaded at startup** (lifespan) and **warmed up** with one dummy `interpret` and `recommend` | The first user doesn't pay for loading the model. Trade-off: the server takes longer to start (about 4 s locally). |
| **Logging middleware** | Every request is logged with its route, status and duration, and each sentence with its top 3. Errors are logged with their traceback. The log file stays out of git, because it contains users' sentences, and it is lost on each redeploy (the free plan has no persistent disk). |
| **CORS** limited to the Vercel site and `localhost` | The browser only lets the app call the API if the API says so. Allowing every site (`*`) was rejected. |

## 3. Why Render and not Vercel for the API

The interface was already on Vercel, so we tried the API there first. **It can't fit:**
- Vercel's Python functions are limited to **500 MB** unzipped (from Vercel's docs, Dec 2026).
- **PyTorch alone is 626 MB**, and all the libraries together take 1.3 GB.
- A serverless function would also reload the model on many requests (a "cold start" each time).

**So the API runs as a container** on Render's free plan.
- **Plan limits** (from Render's page): 512 MB of RAM, "less than 1 CPU", and the service sleeps after 15 minutes without traffic.
- **Before choosing it,** we ran the container on our machine with those limits:

| Limit tested | Result |
|---|---|
| 512 MB of RAM | about **400 MB** used, so it fits |
| 0.5 CPU | ready in 9 s, requests 0.02 to 0.13 s |
| 0.1 CPU (worst case) | ready in 2 min 10 s, requests about 0.8 s |

**Other hosts considered:**
- **Google Cloud Run:** scales to zero, has a free tier, but needs a credit card.
- **Hugging Face Spaces:** free and made for ML demos.

Render was chosen for its simple GitHub integration.

## 4. The Docker image

A **Dockerfile** is the recipe, the **image** is the built result (code plus its exact environment), and a **container** is a running image. The same image runs on our laptops and on Render. That's the point: no "it works on my machine".

| Decision | Effect |
|---|---|
| Base `python:3.12-slim` | the same Python as development, without unused system tools |
| **CPU-only PyTorch** | the default build includes about 3 GB of NVIDIA GPU libraries that a server without a GPU never uses. Image: **2.4 GB instead of about 5 GB** |
| `requirements.txt` copied and installed **before** the code | Docker reuses this slow step as long as the libraries don't change, so a code change rebuilds in seconds |
| **Model downloaded and the 1,775 description sentences embedded at build time** | the server starts in about 4 s and works **with no internet access** (`HF_HUB_OFFLINE=1`) |
| **One PyTorch thread** (`OMP_NUM_THREADS=1`) | on a small CPU, parallel threads compete for it. One thread made requests **about 3× faster** at 0.1 CPU |
| A non-root user | safer: a bug in the app can't modify the system |
| Port from `$PORT` | hosts choose the port, and the image adapts |
| `.dockerignore` allowlist | only `api/`, `engine/`, `data/processed/` and `requirements.txt` go in. No notebooks, no `.venv` (1.3 GB), no logs |

**Why no GPU:**
- MiniLM is small (22 M parameters), and a request embeds one short sentence.
- On CPU this takes milliseconds, so a GPU server would cost much more for no visible gain.
- GPUs matter for training and for large models (LLMs, image generation), not here.

## 5. CI/CD: tested before it goes live

- **CI** (continuous integration): every push is tested automatically.
- **CD** (continuous deployment): every push goes live automatically.
- We use both, **gated**: a push only goes live if CI passes.

```
git push to main
   → GitHub Actions (about 2 min)
       job 1: engine and API tests (23 tests, pytest, CPU-only PyTorch)
       job 2: app lint and production build (the same build Vercel runs)
   ├─ both ✓ → Render rebuilds the API image, Vercel puts the new build live
   └─ any ✗ → nothing changes, the previous version keeps running
```

- **Tests:**
  - **16 engine tests:** response format, budget levels, negation, filters, embeddings, the questionnaire's free-text answers, the evidence sentence, points that add up to the score, unique reading ids, no top 3 for nonsense, the user's words kept.
  - **7 API tests** with FastAPI's `TestClient`, which calls the routes without a server: health, a top 3, an empty sentence and a too-long one refused with 422, a word understood by `/interpret`, switched-off readings respected, nonsense answered with no results.
- **The gates:**
  - Render's Auto-Deploy is set to "After CI Checks Pass".
  - Vercel has two Deployment Checks, one per CI job.
- **Verified on a real push:** Vercel built the new version but kept the old one live until both jobs passed. Render started deploying only after CI finished.
- **Proof the tests can fail:** one test was broken on purpose and pytest caught it.

## 6. Measured performance

| | Local (laptop) | Online (Render free plan) |
|---|---|---|
| Server ready after start | about 4 s | **82 s** after sleeping (measured on 7 Dec, see "Cold start" below) |
| `/interpret` | 10 to 150 ms | about 0.45 to 0.70 s |
| `/recommend` | about 30 ms | about 0.45 to 0.55 s |
| Memory | | about 400 MB of 512 |

Online times include the trip across the internet. Results are identical locally and online.

**Cold start, measured (7 Dec 2026).** Nobody called the server for 18 minutes (the free plan sleeps
after 15), then one request to `/health`:
- `/health` answered after **82 s** (200)
- the next `/recommend` took **0.41 s**, the normal speed

One measurement, so take it as "about a minute and a half", not an exact figure. Most of the wait is
Render starting the container and the API loading the SBERT model. For the demo: open the site
5 minutes early and run one search (`docs/demo-script.md`).

## 7. Difficulties, and how we solved them

| Problem | Cause | Fix |
|---|---|---|
| The browser refused to call the API | **CORS**: the browser first sends an `OPTIONS` "may I?" request, and the API answered 405 with no permission header | FastAPI's CORS middleware, allowing only our site and `localhost` |
| The API couldn't go on Vercel | PyTorch is bigger than Vercel's 500 MB function limit | A Docker container on Render |
| The server crashed at startup | the warm-up called `recommend` with the wrong argument type, and an error during startup stops the whole server | Fixed the call, and learned to test startup before committing |
| The live site kept using the fake engine | the Vercel project had been created by uploading **already-built** files. It never ran a build, so the settings were never read. Proved by comparing Vite's content-hashed file names | Connected the project to GitHub with the Vite preset and `web` as root, so every push now builds |
| Slow requests on the small server | PyTorch's threads competing for less than one CPU | One thread |
| First visit after a pause is slow | the free plan sleeps after 15 minutes | For the demo: open the site a few minutes early. Fix with money: a paid always-on plan |

## 8. Limits, and what we'd do with more time or budget

- **Cold start:** on the free plan, the first visitor after a pause waits about a minute and a half (82 s measured). Fixes:
  - a paid plan that doesn't sleep
  - a scheduled ping every 10 minutes
  - done in the app: the page wakes the server as soon as it loads, says "Waking up the engine…" after 3 s, and offers an offline demo if the server never answers
- **The stored profile lives in the browser only:** the last 5 searches (sentence, questionnaire, switched-off readings, what the engine understood, the top 3) are kept in the browser's local storage, and "Recent" reopens one. Nothing personal reaches the server, and Render's redeploys can't lose it. The cost: another browser or device starts empty. The production path is a small server store (for example Firestore) keyed by an anonymous id, with a way to delete it.
- **No monitoring** beyond the logs. Next steps: error alerts, and latency tracked over time.
- **No model versioning:** the model version is fixed by `requirements.txt` and baked into the image, which is enough for one model. Comparing models in production would need a registry.
- **One instance:** fine for a class demo, and it would need scaling for real traffic.

## 9. Run it yourself

```bash
# API, from the repo root
docker build -t perfume-api .
docker run -p 8000:8000 perfume-api      # then open http://localhost:8000/docs

# Interface, from web/ (create web/.env.local with VITE_USE_MOCK=false to use the local API)
npm ci && npm run dev
```
