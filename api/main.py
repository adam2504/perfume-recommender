from fastapi import FastAPI
from pydantic import BaseModel, Field

from engine import recommend

app = FastAPI(title="Perfume recommender")

class Answers(BaseModel):
    description: str = Field(min_length=1)

class RecommendRequest(BaseModel):
    answers: Answers

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recommend")
def recommend_route(request: RecommendRequest):
    return recommend(request.answers.model_dump(), None)

