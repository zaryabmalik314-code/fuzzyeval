// Same mapping as rating_to_tfn in backend/fuzzy_engine.py
export function ratingToTfn(rating) {
  const m = (rating - 1) / 4;
  return { l: Math.max(0, m - 0.25), m, u: Math.min(1, m + 0.25) };
}

export function membership(x, l, m, u) {
  if (x < l || x > u) return 0;
  if (x <= m) return m === l ? 1 : (x - l) / (m - l);
  return u === m ? 1 : (u - x) / (u - m);
}

export const centroid = ({ l, m, u }) => (l + m + u) / 3;
