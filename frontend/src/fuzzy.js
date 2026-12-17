// Same mapping as rating_to_tfn in backend/fuzzy_engine.py
export function ratingToTfn(rating) {
  const m = (rating - 1) / 4;
  return { l: Math.max(0, m - 0.25), m, u: Math.min(1, m + 0.25) };
}

// Weighted centre of an answer's ratings, 0 to 1. Only moves the backdrop; the API does the ranking.
export function liveScore(ratings, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  return ratings.reduce((sum, r, i) => {
    const { l, m, u } = ratingToTfn(r);
    return sum + ((l + m + u) / 3) * (weights[i] / total);
  }, 0);
}
