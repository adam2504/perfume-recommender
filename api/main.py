from fastapi import FastAPI

from engine import recommend

app = FastAPI(title="Perfume recommender")

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recommend")
def recommend_route(request: dict):
    return recommend(request["answers"], request.get("chips"))