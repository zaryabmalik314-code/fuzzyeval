"""
FuzzyEval API — FastAPI backend
================================
POST /api/query     → send prompt to Groq + Gemini, get both responses
POST /api/judge     → two AI judges score both answers blind, 0–10 per criterion
POST /api/evaluate  → fuzzy inference on the scores, winner and every step
GET  /api/system    → terms, rules and decision surface of the fuzzy system
GET  /api/keys      → which providers have a key saved on the server
GET  /api/health    → health check
"""

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
import os
import time
from collections import deque
from pathlib import Path
from typing import Annotated

from fuzzy_engine import closeness
from inference import CRITERIA, TIE, describe_system, evaluate_answer, quality, stability
from judges import judge_answers
from llm_clients import query_both

load_dotenv(Path(__file__).parent.parent / ".env")

app = FastAPI(title="FuzzyEval", version="1.0.0")

# CORS for React dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Models ────────────────────────────────────────────────────────

class QueryRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=5000)
    # Leave a key empty to use the one saved on the server.
    groq_api_key: str = ""
    gemini_api_key: str = ""
    # The model name goes into the provider URL, so only plain names are allowed.
    groq_model: str = Field("openai/gpt-oss-120b", pattern=r"^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)?$")
    gemini_model: str = Field("gemini-3.8-flash", pattern=r"^gemini-[A-Za-z0-9.-]+$")

class QueryResponse(BaseModel):
    prompt: str
    responses: list[dict]  # [{model_name, provider, response_text, model_id, error}]

class JudgeRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=5000)
    answers: list[str] = Field(..., min_length=2, max_length=2)
    groq_api_key: str = ""
    gemini_api_key: str = ""

    @field_validator("answers")
    @classmethod
    def reasonable_length(cls, answers):
        if any(not a.strip() or len(a) > 40000 for a in answers):
            raise ValueError("Each answer needs 1 to 40,000 characters")
        return answers


Score = Annotated[float, Field(ge=0, le=10, allow_inf_nan=False)]


class EvaluateRequest(BaseModel):
    # One list per answer: relevance, accuracy, completeness, clarity.
    scores: Annotated[list[Annotated[list[Score], Field(min_length=4, max_length=4)]], Field(min_length=2, max_length=2)]


# ── Server keys ───────────────────────────────────────────────────

def server_key(provider: str) -> str:
    return os.getenv(f"{provider.upper()}_API_KEY", "").strip()


# The site is public, so limit how fast visitors can spend the server's keys.
# One evaluation uses two: one to answer, one to judge.
VISITOR_LIMIT, VISITOR_WINDOW = 40, 10 * 60
DAILY_LIMIT, DAY = 600, 24 * 60 * 60
_recent: dict[str, deque] = {}


def _full(name: str, limit: int, window: int, now: float) -> bool:
    times = _recent.setdefault(name, deque())
    while times and now - times[0] > window:
        times.popleft()
    return len(times) >= limit


def check_limit(request: Request) -> None:
    now = time.time()
    if len(_recent) > 5000:
        _recent_all = _recent.get("all", deque())
        _recent.clear()
        _recent["all"] = _recent_all
    visitor = "ip:" + (request.headers.get("x-real-ip") or (request.client.host if request.client else "unknown"))
    if _full(visitor, VISITOR_LIMIT, VISITOR_WINDOW, now):
        raise HTTPException(429, "Too many questions at once. Wait a few minutes, then try again.")
    if _full("all", DAILY_LIMIT, DAY, now):
        raise HTTPException(429, "FuzzyEval has reached its daily limit. Try again tomorrow, or open the demo.")
    _recent[visitor].append(now)
    _recent["all"].append(now)


def pick_keys(req, request: Request) -> tuple[str, str]:
    """The visitor's own keys if given, otherwise the server's, which are rate limited."""
    own = req.groq_api_key.strip(), req.gemini_api_key.strip()
    keys = own[0] or server_key("groq"), own[1] or server_key("gemini")
    if not all(keys):
        raise HTTPException(400, "Add your API keys first.")
    if not all(own):
        check_limit(request)
    return keys


# ── Routes ────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "FuzzyEval"}


@app.get("/api/keys")
async def saved_keys():
    """Say which providers have a key saved on the server. Never returns the keys."""
    return {provider: bool(server_key(provider)) for provider in ("groq", "gemini")}


@app.get("/api/system")
def get_system():
    """The fixed parts of the fuzzy system."""
    return {"criteria": CRITERIA, **describe_system()}


@app.post("/api/query")
async def query_models(req: QueryRequest, request: Request):
    """Send prompt to both LLMs and return their responses."""
    groq_key, gemini_key = pick_keys(req, request)
    responses = await query_both(
        prompt=req.prompt,
        groq_key=groq_key,
        gemini_key=gemini_key,
        groq_model=req.groq_model,
        gemini_model=req.gemini_model,
    )

    return {
        "prompt": req.prompt,
        "responses": [
            {
                "model_name": r.model_name,
                "provider": r.provider,
                "response_text": r.response_text,
                "model_id": r.model_id,
                "error": r.error,
            }
            for r in responses
        ],
    }


@app.post("/api/judge")
async def judge(req: JudgeRequest, request: Request):
    """Two AI judges score both answers without knowing who wrote them."""
    groq_key, gemini_key = pick_keys(req, request)
    result = await judge_answers(req.prompt, req.answers, groq_key, gemini_key)
    if not result["judges"]:
        raise HTTPException(502, "The AI judges didn’t return usable scores.")
    return result


# The first method decides. The others only cross-check it.
METHODS = [
    ("additive", "Additive (this system)", lambda s: quality(s, "additive")),
    ("maxproduct", "Mamdani, max–product", lambda s: quality(s, "maxproduct")),
    ("minmax", "Mamdani, max–min", lambda s: quality(s, "minmax")),
    ("topsis", "Fuzzy TOPSIS", lambda s: 100 * closeness(s)),
    ("average", "Simple average (not fuzzy)", lambda s: 10 * sum(s) / len(s)),
]


def pick(a: float, b: float) -> int | None:
    """0 or 1 for the better answer, None for a tie."""
    return None if abs(a - b) <= TIE else (0 if a > b else 1)


@app.post("/api/evaluate")
def evaluate(req: EvaluateRequest):
    """Fuzzy inference on both answers, with every step."""
    a, b = req.scores
    methods = []
    for method_id, name, run in METHODS:
        values = [run(a), run(b)]
        methods.append({"id": method_id, "name": name, "values": values, "winner": pick(*values)})
    return {
        "answers": [evaluate_answer(a), evaluate_answer(b)],
        "winner": methods[0]["winner"],
        "methods": methods,
        "stability": stability(a, b),
    }


# ── Serve frontend build (production) ─────────────────────────────

frontend_build = Path(__file__).parent.parent / "frontend" / "dist"
if frontend_build.exists():
    app.mount("/", StaticFiles(directory=str(frontend_build), html=True), name="frontend")
