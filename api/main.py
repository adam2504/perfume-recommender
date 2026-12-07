import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from engine import get_engine, interpret, recommend

# Logs: one line per event, in the terminal AND in logs/api.log (kept after the server stops).
LOG_DIR = Path(__file__).resolve().parent.parent / "logs"
LOG_DIR.mkdir(exist_ok=True)

logger = logging.getLogger("api")          # our own logger, so other libraries keep their settings
logger.setLevel(logging.INFO)
formatter = logging.Formatter("%(asctime)s %(levelname)s %(message)s")
for handler in [logging.StreamHandler(), logging.FileHandler(LOG_DIR / "api.log", encoding="utf-8")]:
    handler.setFormatter(formatter)
    logger.addHandler(handler)

# Length limits (the API is public, so a huge text must not reach the model). Same limits as the app's inputs.
# The model reads about 256 tokens (roughly 1,000 characters), so a longer sentence would be cut anyway.
MAX_TEXT = 1000     # the description sentence
MAX_ANSWER = 300    # each free-text answer of the questionnaire
MAX_ITEMS = 100     # each list (notes, seasons, removed readings...)
Word = Annotated[str, Field(max_length=100)]        # one value: a note, a season, an id
Answer = Annotated[str, Field(max_length=MAX_ANSWER)]

class Answers(BaseModel):
    description: str = Field(min_length=1, max_length=MAX_TEXT)
    familyPrefs: dict[Word, Word] = Field(default={}, max_length=MAX_ITEMS)
    notesLiked: list[Word] = Field(default=[], max_length=MAX_ITEMS)
    notesAvoided: list[Word] = Field(default=[], max_length=MAX_ITEMS)
    emotions: list[Word] = Field(default=[], max_length=MAX_ITEMS)
    seasons: list[Word] = Field(default=[], max_length=MAX_ITEMS)
    gender: Word | None = None
    occasion: Word | None = None
    intensity: int | None = None
    longevity: int | None = None
    budgetMax: float | None = None
    hasReference: bool | None = None
    emotionText: Answer = ""
    referencePerfume: Answer = ""
    avoid: Answer = ""
    clarifications: dict[Word, Word | None] = Field(default={}, max_length=MAX_ITEMS)

class Chips(BaseModel):
    removed: list[Word] = Field(default=[], max_length=MAX_ITEMS)   # readings the user switched off in the app. The engine re-reads the text without them

class RecommendRequest(BaseModel):
    answers: Answers
    chips: Chips = Field(default_factory=Chips)
    anyway: bool = False   # "Show the closest anyway": rank even when nothing was understood

class InterpretAnswers(Answers):          # everything from Answers...
    description: str = Field(default="", max_length=MAX_TEXT)   # ...but description is now optional

class InterpretRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT)
    answers: InterpretAnswers = Field(default_factory=InterpretAnswers)
    removed: list[Word] = Field(default=[], max_length=MAX_ITEMS)

@asynccontextmanager
async def lifespan(app):
    get_engine()          # initialize the engine (loads models, etc.)
    interpret("warm up")
    recommend(answers={"description": "warm up"})
    logger.info("engine initialized")
    yield                  # the server runs here, answering requests
    logger.info("stopping")      # runs once, when you stop the server (Ctrl+C)

app = FastAPI(title="Perfume recommender", lifespan=lifespan)

# Which web pages may call this API from a browser (CORS).
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"http://localhost:\d+",                       # the app in development, any port
    allow_origins=["https://perfume-recommender-jade.vercel.app"],     # the app online
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    try:
        response = await call_next(request)          # runs the route
    except Exception:
        logger.exception("%s %s crashed", request.method, request.url.path)   # ERROR, with the traceback
        raise
    ms = (time.perf_counter() - start) * 1000
    logger.info("%s %s %s %.0f ms", request.method, request.url.path, response.status_code, ms)
    return response

@app.get("/health")
def health():
    return {"status": "ok"}

@app.post("/recommend")
def recommend_route(request: RecommendRequest):
    recommendation = recommend(request.answers.model_dump(), {"removed": request.chips.removed}, anyway=request.anyway)
    names = [perfume["name"] for perfume in recommendation["results"]]
    logger.info('recommend: "%s" -> %s', request.answers.description, ", ".join(names))
    return recommendation

@app.post("/interpret")
def interpret_route(request: InterpretRequest):
    result = interpret(request.text, request.answers.model_dump(), request.removed)
    logger.info('interpret: "%s" -> %d chips', request.text, len(result["chips"]))
    return result