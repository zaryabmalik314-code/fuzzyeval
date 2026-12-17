const SCALE = ["Very poor", "Poor", "Fair", "Good", "Very good"];

const path = ({ l, m, u }) => `M${l * 100} 40L${m * 100} 2L${u * 100} 40Z`;

/** Draws triangular fuzzy numbers on the 0 to 1 quality scale. */
export default function FuzzyPlot({ series, label }) {
  return (
    <div className="plot" role="img" aria-label={label}>
      <svg viewBox="0 0 100 41" preserveAspectRatio="none" aria-hidden="true">
        {[0, 25, 50, 75, 100].map((x) => (
          <line key={x} className="plot-grid" x1={x} x2={x} y1="0" y2="40" />
        ))}
        {series.map((s) => (
          <path key={s.slot} className={`plot-shape slot-${s.slot}`} d={path(s.tfn)}
            style={{ d: `path("${path(s.tfn)}")` }} />
        ))}
        <line className="plot-base" x1="0" x2="100" y1="40" y2="40" />
      </svg>
      <div className="plot-scale" aria-hidden="true">
        {SCALE.map((s) => <span key={s}>{s}</span>)}
      </div>
    </div>
  );
}
