"""
Hierarchical Mamdani fuzzy inference for chatbot answers
========================================================
Four crisp scores (0-10) go in, one quality score (0-100) comes out.

    Relevance    + Accuracy  -> Substance   (25 rules)
    Completeness + Clarity   -> Delivery    (25 rules)
    Substance    + Delivery  -> Quality     (25 rules)

A flat system with four inputs and five terms would need 5^4 = 625 rules.
The hierarchy needs 75, few enough to read and defend.

AND = product, implication = product (scale), aggregation = sum,
defuzzification = centroid. This is Kosko's additive fuzzy system. That family is a
proven universal approximator: with enough rules it can fit any continuous function
on a bounded range (Kosko 1994, "Fuzzy systems as universal approximators").

Why sum and not the classic max? With these rules, both classic Mamdani versions
sometimes lower the result slightly when a score goes up (by up to 0.8 points per
stage with product, 1.1 with min). With sum that never happened in any test.
Both still run as a cross-check.

Because the output sets have equal areas and the strengths add up to 1, the
centroid here equals a zero-order Sugeno weighted average.
Pure Python on purpose: no numpy needed in production.
"""

from functools import lru_cache
from itertools import product

TERMS = ["Very poor", "Poor", "Fair", "Good", "Very good"]
CENTRES = [0.0, 25.0, 50.0, 75.0, 100.0]
HALF_WIDTH = 25.0

# Conclusions use nine grades, twice as fine as the inputs. With only five, two
# strong answers with different scores often ended on exactly the same quality.
GRADES = ["Very poor", "Poor minus", "Poor", "Fair minus", "Fair", "Fair plus", "Good", "Good plus", "Very good"]
GRADE_CENTRES = [12.5 * i for i in range(9)]
GRADE_WIDTH = 12.5

# The two end sets are full triangles that reach past 0 and 100. With half
# triangles a centroid could never reach either end of the scale.
STEP = 0.5
UNIVERSE = [-12.5 + STEP * i for i in range(int(125 / STEP) + 1)]

# Each table is [first input term][second input term] -> grade, 0 = Very poor ... 8 = Very good.
STAGES = {
    "substance": {
        "name": "Substance",
        "inputs": ["Relevance", "Accuracy"],
        "why": "Accuracy sets the ceiling. If it’s only good, perfect relevance can’t lift substance above Good.",
        "rules": [
            [0, 0, 1, 2, 2],
            [0, 2, 2, 3, 4],
            [0, 2, 4, 5, 6],
            [1, 2, 4, 6, 7],
            [1, 3, 5, 6, 8],
        ],
    },
    "delivery": {
        "name": "Delivery",
        "inputs": ["Completeness", "Clarity"],
        "why": "Here one strength can partly make up for a weakness in the other.",
        "rules": [
            [0, 0, 1, 2, 3],
            [0, 2, 3, 4, 5],
            [2, 3, 4, 5, 6],
            [3, 4, 5, 6, 7],
            [4, 5, 6, 7, 8],
        ],
    },
    "quality": {
        "name": "Quality",
        "inputs": ["Substance", "Delivery"],
        "why": "Substance sets the ceiling. If it’s poor, perfect delivery can’t lift quality above Poor.",
        "rules": [
            [0, 0, 0, 1, 1],
            [1, 2, 2, 2, 2],
            [2, 3, 4, 5, 5],
            [3, 4, 5, 6, 6],
            [4, 5, 6, 7, 8],
        ],
    },
}

CRITERIA = ["Relevance", "Accuracy", "Completeness", "Clarity"]


def fuzzify(x: float) -> list[float]:
    """Membership of x (0-100) in each term. The five values always add up to 1."""
    return [max(0.0, 1 - abs(x - c) / HALF_WIDTH) for c in CENTRES]


# Membership of every sample point in every output term, worked out once.
_SHAPES = [[max(0.0, 1 - abs(z - c) / GRADE_WIDTH) for z in UNIVERSE] for c in GRADE_CENTRES]


METHODS = {
    # name: (AND and implication, aggregation)
    "additive": ("product", "sum"),
    "maxproduct": ("product", "max"),
    "minmax": ("min", "max"),
}


def defuzzify(strengths: list[float], method: str = "additive") -> float:
    """Centroid of the combined output set."""
    implication, aggregation = METHODS[method]
    join = sum if aggregation == "sum" else max
    active = [(s, shape) for s, shape in zip(strengths, _SHAPES) if s > 0]
    area = moment = 0.0
    for i, z in enumerate(UNIVERSE):
        mu = join(min(s, shape[i]) if implication == "min" else s * shape[i] for s, shape in active)
        area += mu
        moment += mu * z
    return moment / area


def infer(stage: str, x: float, y: float, method: str = "additive") -> dict:
    """Run one 25-rule stage on two crisp inputs (0-100)."""
    table = STAGES[stage]["rules"]
    first, second = fuzzify(x), fuzzify(y)
    fired = []
    for i, j in product(range(5), repeat=2):
        both = min(first[i], second[j]) if METHODS[method][0] == "min" else first[i] * second[j]
        if both > 0:
            fired.append({"first": i, "second": j, "then": table[i][j], "strength": both})

    # Combine the rules that share a conclusion.
    join = sum if METHODS[method][1] == "sum" else (lambda values: max(values, default=0.0))
    strengths = [join(r["strength"] for r in fired if r["then"] == k) for k in range(len(GRADES))]
    output = defuzzify(strengths, method)

    return {
        "inputs": [x, y],
        "memberships": [first, second],
        "fired": sorted(fired, key=lambda r: -r["strength"]),
        "strengths": strengths,
        "output": output,
    }


@lru_cache(maxsize=20000)
def _output(stage: str, x: float, y: float, method: str) -> float:
    return infer(stage, x, y, method)["output"]


def quality(scores, method: str = "additive") -> float:
    """Final quality (0-100) from four scores on 0-10."""
    r, a, c, k = (s * 10 for s in scores)
    substance = _output("substance", r, a, method)
    delivery = _output("delivery", c, k, method)
    return _output("quality", substance, delivery, method)


def evaluate_answer(scores: list[float]) -> dict:
    """Every step of the inference for one answer."""
    r, a, c, k = (s * 10 for s in scores)
    substance = infer("substance", r, a)
    delivery = infer("delivery", c, k)
    final = infer("quality", substance["output"], delivery["output"])
    degrees = fuzzify(final["output"])
    return {
        "quality": final["output"],
        "terms": sorted(
            ({"term": TERMS[i], "degree": d} for i, d in enumerate(degrees) if d > 0.005),
            key=lambda t: -t["degree"],
        ),
        "stages": {"substance": substance, "delivery": delivery, "quality": final},
    }


TIE = 0.05  # points out of 100


def stability(scores_a: list[float], scores_b: list[float]) -> dict:
    """Decide again with every score one point lower, the same, or one point higher.

    Eight scores with three options each give 3^8 = 6,561 cases.
    """
    def nearby(scores):
        options = [(max(0.0, s - 1), s, min(10.0, s + 1)) for s in scores]
        return [quality(case) for case in product(*options)]

    first, second = nearby(scores_a), nearby(scores_b)
    wins_a = sum(x - y > TIE for x in first for y in second)
    wins_b = sum(y - x > TIE for x in first for y in second)
    total = len(first) * len(second)
    return {"wins": [wins_a, wins_b], "ties": total - wins_a - wins_b, "total": total}


SURFACE_SIZE = 41


@lru_cache(maxsize=1)
def describe_system() -> dict:
    """The fixed parts of the system: terms, rules and the quality decision surface."""
    axis = [100 * i / (SURFACE_SIZE - 1) for i in range(SURFACE_SIZE)]
    return {
        "terms": TERMS,
        "grades": GRADES,
        "stages": STAGES,
        "surface": [[round(_output("quality", s, d, "additive"), 2) for s in axis] for d in axis],
    }
