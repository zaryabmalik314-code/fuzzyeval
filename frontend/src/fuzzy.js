// Same five triangular sets as backend/inference.py, for drawing only. The server decides.
export const CENTRES = [0, 25, 50, 75, 100];

export const GRADE_CENTRES = CENTRES.concat(12.5, 37.5, 62.5, 87.5).sort((p, q) => p - q);

export const triangle = (x, centre, width = 25) => Math.max(0, 1 - Math.abs(x - centre) / width);

/** The terms a value (0-100) belongs to, strongest first. */
export const describe = (x, terms) =>
  CENTRES.map((c, i) => ({ term: terms[i], degree: triangle(x, c) }))
    .filter((t) => t.degree > 0.005)
    .sort((p, q) => q.degree - p.degree);

export const inWords = (list) => list.map((t) => `${t.term} ${t.degree.toFixed(2)}`).join(", ");
