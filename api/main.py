from fastapi import FastAPI
from pydantic import BaseModel, Field

from engine import recommend

app = FastAPI(title="Perfume recommender")

class Answers(BaseModel):
    description: str = Field(min_length=1)
    familyPrefs: dict[str, str] | None = Field(default_factory=dict)
    notesLiked: list[str] | None = Field(default_factory=list)
    notesAvoided: list[str] | None = Field(default_factory=list)
    emotions: list[str] | None = Field(default_factory=list)
    seasons: list[str] | None = Field(default_factory=list)
    gender: str | None = None
    occasion: str | None = None
    intensity: int | None = None
    longevity: int | None = None
    budgetMax: float | None = None
    hasReference: bool | None = None
    emotionText: str | None = Field(default_factory=lambda: "")
    referencePerfume: str | None = Field(default_factory=lambda: "")
    avoid: list[str] | None = Field(default_factory=list)
    clarifications: dict[str, str | None] | None = Field(default_factory=dict) 

class RecommendRequest(BaseModel):
    answers: Answers

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recommend")
def recommend_route(request: RecommendRequest):
    return recommend(request.answers.model_dump(), None)

