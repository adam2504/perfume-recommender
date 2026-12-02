from fastapi import FastAPI
from pydantic import BaseModel

from engine import recommend

app = FastAPI(title="Perfume recommender")

class Answers(BaseModel):
    description: str

class RecommendRequest(BaseModel):
    answers: Answers

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recommend")
def recommend_route(request: RecommendRequest):
    return recommend(request.answers.description, request.get("chips"))

