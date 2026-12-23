"""
Fuzzy TOPSIS with triangular fuzzy numbers (Chen 2000, adapted)
===============================================================
Used as a second opinion on the Mamdani result. It works differently:
instead of rules, it measures how close each answer is to an ideal one.

Each score s (0-10) becomes a TFN on [0, 1]:
  x = s / 10,  TFN = (max(0, x - 0.25), x, min(1, x + 0.25))
"""

import math

DELTA = 0.25

# Importance of Relevance, Accuracy, Completeness, Clarity.
WEIGHTS = (5, 4, 3, 3)


def to_tfn(score: float) -> tuple[float, float, float]:
    x = score / 10
    return (max(0.0, x - DELTA), x, min(1.0, x + DELTA))


def vertex_distance(a, b) -> float:
    return math.sqrt(sum((p - q) ** 2 for p, q in zip(a, b)) / 3)


def closeness(scores: list[float], weights=WEIGHTS) -> float:
    """Closeness coefficient d- / (d- + d+), from 0 (worst) to 1 (ideal)."""
    near = far = 0.0
    for score, weight in zip(scores, weights):
        w = weight / sum(weights)
        tfn = tuple(w * v for v in to_tfn(score))
        far += vertex_distance(tfn, (w, w, w))
        near += vertex_distance(tfn, (0.0, 0.0, 0.0))
    return near / (near + far)
