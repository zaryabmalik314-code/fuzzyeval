"""
FuzzyEval API — FastAPI backend
================================
POST /api/query     → send prompt to Groq + Gemini, get both responses
POST /api/evaluate  → rate both responses, run fuzzy TOPSIS, get ranking
GET  /api/keys      → which providers have a key saved on the server
GET  /api/health    → health check
"""

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import os
import time
from collections import deque
from pathlib import Path

from llm_clients import query_both
from fuzzy_engine import fuzzy_topsis, LINGUISTIC_LABELS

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

class EvaluateRequest(BaseModel):
    ratings: dict[str, list[int]]  # {model_name: [r1, r2, r3, r4]} each 1–5
    criteria_weights: list[int]    # importance of each criterion, 1–5
    criteria_names: list[str] = ["Relevance", "Accuracy", "Completeness", "Clarity"]

class ConfigResponse(BaseModel):
    criteria: list[dict]
    linguistic_scale: dict[int, str]
    models: dict


# ── Server keys ───────────────────────────────────────────────────

def server_key(provider: str) -> str:
    return os.getenv(f"{provider.upper()}_API_KEY", "").strip()


# The site is public, so limit how fast visitors can spend the server's keys.
VISITOR_LIMIT, VISITOR_WINDOW = 20, 10 * 60
DAILY_LIMIT, DAY = 300, 24 * 60 * 60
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


# ── Routes ────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "FuzzyEval"}


@app.get("/api/keys")
async def saved_keys():
    """Say which providers have a key saved on the server. Never returns the keys."""
    return {provider: bool(server_key(provider)) for provider in ("groq", "gemini")}


@app.get("/api/config")
async def get_config():
    """Return default criteria, scale, and available models."""
    return {
        "criteria": [
            {"name": "Relevance", "description": "How well the response addresses the prompt"},
            {"name": "Accuracy", "description": "Factual correctness of the response"},
            {"name": "Completeness", "description": "How thoroughly the response covers the topic"},
            {"name": "Clarity", "description": "How clear and well-structured the response is"},
        ],
        "linguistic_scale": LINGUISTIC_LABELS,
        "models": {
            "groq": [
                {"id": "llama-3.1-70b-versatile", "name": "Llama 3.1 70B"},
                {"id": "llama-3.1-8b-instant", "name": "Llama 3.1 8B"},
                {"id": "mixtral-8x7b-32768", "name": "Mixtral 8x7B"},
                {"id": "gemma2-9b-it", "name": "Gemma 2 9B"},
            ],
            "gemini": [
                {"id": "gemini-1.5-flash", "name": "Gemini 1.5 Flash"},
                {"id": "gemini-1.5-pro", "name": "Gemini 1.5 Pro"},
                {"id": "gemini-2.0-flash", "name": "Gemini 2.0 Flash"},
            ],
        },
    }


@app.post("/api/query")
async def query_models(req: QueryRequest, request: Request):
    """Send prompt to both LLMs and return their responses."""
    groq_key = req.groq_api_key.strip() or server_key("groq")
    gemini_key = req.gemini_api_key.strip() or server_key("gemini")
    if not groq_key or not gemini_key:
        raise HTTPException(400, "Add your API keys first.")
    if not (req.groq_api_key.strip() and req.gemini_api_key.strip()):
        check_limit(request)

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


@app.post("/api/evaluate")
async def evaluate(req: EvaluateRequest):
    """Run fuzzy TOPSIS evaluation on rated responses."""
    # Validate
    n_criteria = len(req.criteria_names)
    for model, rats in req.ratings.items():
        if len(rats) != n_criteria:
            raise HTTPException(
                status_code=400,
                detail=f"{model} has {len(rats)} ratings, expected {n_criteria}",
            )
        for r in rats:
            if not (1 <= r <= 5):
                raise HTTPException(
                    status_code=400,
                    detail=f"Rating must be 1–5, got {r} for {model}",
                )

    if len(req.criteria_weights) != n_criteria:
        raise HTTPException(
            status_code=400,
            detail=f"Expected {n_criteria} weights, got {len(req.criteria_weights)}",
        )

    result = fuzzy_topsis(
        ratings=req.ratings,
        criteria_weights=req.criteria_weights,
        criteria_names=req.criteria_names,
    )

    return result


# ── Serve frontend build (production) ─────────────────────────────

frontend_build = Path(__file__).parent.parent / "frontend" / "dist"
if frontend_build.exists():
    app.mount("/", StaticFiles(directory=str(frontend_build), html=True), name="frontend")
