import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from pydantic import BaseModel, Field

from engine import get_engine, interpret, recommend

class Answers(BaseModel):
    description: str = Field(min_length=1)
    familyPrefs: dict[str, str] = {}
    notesLiked: list[str] = []
    notesAvoided: list[str] = []
    emotions: list[str] = []
    seasons: list[str] = []
    gender: str | None = None
    occasion: str | None = None
    intensity: int | None = None
    longevity: int | None = None
    budgetMax: float | None = None
    hasReference: bool | None = None
    emotionText: str = ""
    referencePerfume: str = ""
    avoid: str = ""
    clarifications: dict[str, str | None] = {}

class RecommendRequest(BaseModel):
    answers: Answers

class InterpretAnswers(Answers):          # everything from Answers...
    description: str = ""                 # ...but description is now optional

class InterpretRequest(BaseModel):
    text: str = Field(min_length=1)
    answers: InterpretAnswers = Field(default_factory=InterpretAnswers)
    removed: list[str] = []

@asynccontextmanager
async def lifespan(app):
    get_engine()          # initialize the engine (loads models, etc.)
    interpret("warm up")
    recommend(answers={"description": "warm up"})
    print("engine initialized")      # runs once, before the first request
    yield                  # the server runs here, answering requests
    print("stopping")      # runs once, when you stop the server (Ctrl+C)

app = FastAPI(title="Perfume recommender", lifespan=lifespan)

@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)          # runs the route
    ms = (time.perf_counter() - start) * 1000
    print(request.method, request.url.path, response.status_code, f"{ms:.0f} ms")
    return response

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recommend")
def recommend_route(request: RecommendRequest):
    recommendation = recommend(request.answers.model_dump(), None)
    names = [perfume["name"] for perfume in recommendation["results"]]
    print(f'recommend: "{request.answers.description}" -> {", ".join(names)}')
    return recommendation

@app.post("/interpret")
def interpret_route(request: InterpretRequest):
    result = interpret(request.text, request.answers.model_dump(), request.removed)
    print(f'interpret: "{request.text}" -> {result}')
    return result