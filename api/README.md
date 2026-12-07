# api/

FastAPI server around `engine/`. Live at https://perfume-recommender-o2e3.onrender.com (interactive docs at `/docs`).

| Route | What |
|---|---|
| `GET /health` | `{"status": "ok"}` once the engine is loaded. The app calls it on load to wake the server |
| `POST /interpret` | the sentence -> what was understood (readings with their words and scores) and the open questions. Called after each typing pause |
| `POST /recommend` | the answers and the readings switched off (the engine re-reads the sentence itself) -> the top 3, each with its scores, explanation, evidence sentence and points, or no results and `notUnderstood` when nothing says what the user wants |

Exact shapes: [`docs/api-contract.md`](../docs/api-contract.md) (latest version at the bottom) and `web/src/types.ts`.

**In `main.py`**
- **Startup:** the engine is loaded and warmed up once, so the first user doesn't wait for the model.
- **Validation:** pydantic models. A wrong or too-long request gets 422: sentence over 1,000 characters, a free-text answer over 300, a list over 100 items.
- **CORS:** only the live app and `localhost` may call it from a browser.
- **Logs:** every request with its status and duration, each sentence with its top 3, in the terminal and in `logs/api.log`. That file contains users' sentences, so it's not in git.

**Run and test**

```bash
uvicorn api.main:app --port 8000      # from the repo root
python -m pytest api/tests -q         # 7 tests, no server needed (FastAPI's TestClient)
```

How it's packaged and deployed (Docker, Render, CI): [`docs/deployment.md`](../docs/deployment.md).
