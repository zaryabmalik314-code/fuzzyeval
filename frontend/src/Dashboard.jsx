import { lazy, Suspense } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CRITERIA, LABELS } from "./config";
import { centroid } from "./fuzzy";

const Terrain = lazy(() => import("./Terrain"));
const SCORES = [1, 2, 3, 4, 5];
const NAMES = CRITERIA.map((c) => c.name);

export function Answers({ models }) {
  return (
    <section className="answers" aria-label="Answers">
      {models.map((m) => (
        <article key={m.key} className={`panel answer slot-${m.slot}`}>
          <h2><i className="dot" />{m.name}</h2>
          <div className="prose" tabIndex={0} role="region" aria-label={`Answer from ${m.name}`}>
            <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{m.text}</Markdown>
          </div>
        </article>
      ))}
    </section>
  );
}

export default function Dashboard({ models, ratings, weights, results, isSample, onRate, onWeight }) {
  const [a, b] = models;
  return (
    <>
    <div className="dash">
      <div className="main">
        <Overview {...{ models, ratings, weights, results, isSample }} />
        <Answers models={models} />
        {results ? (
          <div className="evidence">
            <Distance models={models} results={results} />
            <Lead a={a} b={b} results={results} />
            <Robustness a={a} b={b} results={results} />
          </div>
        ) : <Upcoming />}
      </div>
      <Scoring {...{ models, ratings, weights, onRate, onWeight }} />
    </div>
    {results && <Method models={models} results={results} />}
    {results && <FinalVerdict a={a} b={b} results={results} />}
    </>
  );
}

function Upcoming() {
  return (
    <section className="panel upcoming">
      <h2>What you get after scoring</h2>
      <ul>
        <li><h3>The winner</h3><p>A closeness score for each answer, and how big the lead is.</p></li>
        <li><h3>The reason</h3><p>Which criteria won it, and for which answer.</p></li>
        <li><h3>The stress test</h3><p>Whether the winner survives all 625 importance settings.</p></li>
        <li><h3>The full calculation</h3><p>Every fuzzy TOPSIS step with your numbers.</p></li>
      </ul>
    </section>
  );
}

const rowId = (m, i) => `score-${m.slot}-${i}`;

function goTo(id) {
  const row = document.getElementById(id);
  row.scrollIntoView({ block: "center" });
  row.querySelector("input").focus({ preventScroll: true, focusVisible: true });
}

function Overview({ models, ratings, weights, results, isSample }) {
  const [a, b] = models;
  const gap = results ? results.scores[a.key].cc - results.scores[b.key].cc : 0;
  const size = Math.abs(gap);

  // Same order as the scoring panel: criterion by criterion.
  const missing = CRITERIA.flatMap((c, i) =>
    models.filter((m) => ratings[m.key][i] === null).map((m) => ({ id: rowId(m, i), label: `${c.name}, ${m.name}` })));
  const left = missing.length;

  let title = "Now score the answers";
  let detail = "Read both, then rate each one from 1 to 5 on the four criteria. The ranking appears when all 8 are scored.";
  if (left > 0 && left < 8) {
    title = `${left} ${left === 1 ? "score" : "scores"} to go`;
    detail = "The ranking appears when all 8 are scored.";
  }
  if (results) {
    if (size < 0.00005) {
      title = "Dead level";
      detail = "Both answers are equally close to the ideal.";
    } else {
      title = `${(gap > 0 ? a : b).name} leads`;
      detail = `Ahead by ${size.toFixed(3)} in closeness to the ideal. ${size < 0.05 ? "That is practically a tie." : size < 0.15 ? "That is a moderate lead." : "That is a clear lead."}`;
    }
  }

  return (
    <section className="panel overview">
      <Suspense fallback={null}>
        <Terrain ratings={models.map((m) => ratings[m.key])} weights={weights} labels={NAMES} />
      </Suspense>
      <div className="verdict" aria-live="polite">
        <h1>{title}</h1>
        <p>{detail}</p>
        {left > 0 && <button type="button" className="btn next" onClick={() => goTo(missing[0].id)}>Next: {missing[0].label}</button>}
        {results && left === 0 && (
          <button type="button" className="btn next" onClick={() => document.getElementById("final-verdict").scrollIntoView({ block: "center" })}>See the final verdict</button>
        )}
        {isSample && <p className="sample">Demo: both answers were written for this example, not produced by a model.</p>}
      </div>
      <dl className="scores">
        {models.map((m) => (
          <div key={m.key} className={`slot-${m.slot}`}>
            <dt><i className="dot" />{m.name}</dt>
            {results && <dd>{results.scores[m.key].cc.toFixed(3)}</dd>}
          </div>
        ))}
      </dl>
      <p className="ridges">Ridges, back to front: {NAMES.join(", ")}.</p>
      <p className="axis">
        <span>Very poor</span>
        <span>Each ridge is a fuzzy rating. Taller means more important. White is where both overlap.</span>
        <span>Very good</span>
      </p>
    </section>
  );
}

function Scoring({ models, ratings, weights, onRate, onWeight }) {
  return (
    <section className="panel scoring">
      <h2>Score the answers</h2>
      {CRITERIA.map((c, i) => (
        <div key={c.name} className="criterion">
          <div className="criterion-head">
            <h3>{c.name}</h3>
            <label>Importance
              <select value={weights[i]} onChange={(e) => onWeight(i, Number(e.target.value))} aria-label={`Importance of ${c.name}`}>
                {SCORES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
          </div>
          <p className="criterion-about">{c.desc}</p>
          {models.map((m) => {
            const value = ratings[m.key][i];
            return (
              <fieldset key={m.key} id={rowId(m, i)} className={`slot-${m.slot} ${value === null ? "unscored" : ""}`}>
                <legend><span>{m.name}</span><b>{LABELS[value] || "Not scored"}</b></legend>
                <div className="scale">
                  {SCORES.map((v) => (
                    <label key={v} className={v <= value ? "on" : ""}>
                      <input type="radio" name={`${c.name}-${m.key}`} checked={v === value}
                        onChange={() => onRate(m.key, i, v)} aria-label={`${v}, ${LABELS[v]}`} />
                      <span>{v}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            );
          })}
        </div>
      ))}
    </section>
  );
}

function Distance({ models, results }) {
  return (
    <section className="panel">
      <h2>Distance to the ideal</h2>
      <p className="about">The best answer sits near the ideal and far from the worst case.</p>
      <div className="tracks">
        {models.map((m) => {
          const s = results.scores[m.key];
          return (
            <div key={m.key} className={`track slot-${m.slot}`}>
              <h3>{m.name}<b>{s.cc.toFixed(3)}</b></h3>
              <div className="rail"><i style={{ width: `${s.cc * 100}%` }} /><b style={{ left: `${s.cc * 100}%` }} /></div>
              <p><span>{s.d_minus.toFixed(3)} from the worst</span><span>{s.d_plus.toFixed(3)} to the ideal</span></p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Lead({ a, b, results }) {
  const rows = NAMES.map((name) => ({
    name,
    diff: centroid(results.scores[a.key].weighted_tfns[name]) - centroid(results.scores[b.key].weighted_tfns[name]),
  }));
  const max = Math.max(0.1, ...rows.map((r) => Math.abs(r.diff)));
  return (
    <section className="panel">
      <h2>Where the lead comes from</h2>
      <p className="about">Weighted gap on each criterion. Bars point to the stronger answer.</p>
      <div className="lead-names"><span className="slot-a">{a.name}</span><span className="slot-b">{b.name}</span></div>
      <ul className="gaps">
        {rows.map(({ name, diff }) => {
          const even = Math.abs(diff) < 0.0005;
          const side = diff > 0 ? "right" : "left";
          return (
            <li key={name} className={diff > 0 ? "slot-a" : "slot-b"}>
              <span>{name}</span><b>{even ? "Even" : Math.abs(diff).toFixed(3)}</b>
              <div className="split"><i style={{ width: even ? 0 : `${(Math.abs(diff) / max) * 50}%`, [side]: "50%" }} /></div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Robustness({ a, b, results }) {
  const s = results.sensitivity;
  const top = s.wins[a.key] >= s.wins[b.key] ? a : b;
  const wins = s.wins[top.key];
  const peak = Math.max(0.02, ...s.margins.map(Math.abs));
  let summary = `${top.name} wins ${wins} of them.`;
  if (wins === 0) summary = "The answers tie under every one.";
  else if (s.wins[a.key] === s.wins[b.key]) summary = `Each answer wins ${wins} of them.`;
  else if (wins === s.total) summary = `${top.name} wins all of them, so the importance you choose can’t change the winner.`;
  return (
    <section className="panel robust">
      <h2>Does the result hold up?</h2>
      <p className="about">Your scores, re-ranked under all {s.total} possible importance settings. {summary}</p>
      <svg className="cells" viewBox="0 0 25 25" role="img" aria-label={summary}>
        {s.margins.map((m, i) => (
          <rect key={i} x={(i % 25) + 0.08} y={Math.floor(i / 25) + 0.08} width=".84" height=".84" rx=".18"
            className={m === 0 ? "even" : m > 0 ? "slot-a" : "slot-b"}
            fillOpacity={m === 0 ? 1 : 0.25 + 0.75 * (Math.abs(m) / peak)} />
        ))}
      </svg>
      <p className="about caption">Each cell is one setting. Rows vary Relevance and Accuracy, columns vary Completeness and Clarity. Brighter means a bigger lead.</p>
      <ul className="key">
        <li className="slot-a"><i className="dot" />{a.name}: {s.wins[a.key]}</li>
        <li className="slot-b"><i className="dot" />{b.name}: {s.wins[b.key]}</li>
        <li><i className="dot" />Tie: {s.ties}</li>
      </ul>
    </section>
  );
}

const list = (names) => new Intl.ListFormat("en").format(names.map((n) => n.toLowerCase()));

function FinalVerdict({ a, b, results }) {
  const { scores, sensitivity } = results;
  const gap = scores[a.key].cc - scores[b.key].cc;
  const size = Math.abs(gap);
  const tie = size < 0.00005;
  const [win, lose] = gap >= 0 ? [a, b] : [b, a];

  const diffs = NAMES.map((name) => ({
    name,
    diff: centroid(scores[win.key].weighted_tfns[name]) - centroid(scores[lose.key].weighted_tfns[name]),
  }));
  const ahead = diffs.filter((d) => d.diff > 0.0005).sort((x, y) => y.diff - x.diff).map((d) => d.name);
  const behind = diffs.filter((d) => d.diff < -0.0005).sort((x, y) => x.diff - y.diff).map((d) => d.name);

  let title = `${win.name} wins`;
  if (tie) title = "It’s a tie";
  else if (size < 0.05) title = `${win.name} wins, but only just`;
  else if (size >= 0.15) title = `${win.name} wins clearly`;

  let reason;
  if (!ahead.length && !behind.length) reason = "Both answers scored the same on every criterion.";
  else if (tie) reason = `${a.name} and ${b.name} are strong on different criteria, and the differences cancel out.`;
  else {
    reason = `It scored higher on ${list(ahead)}.`;
    reason += behind.length ? ` ${lose.name} was better on ${list(behind)}, but not by enough to change the result.` : ` ${lose.name} didn’t score higher on anything.`;
  }

  const wins = sensitivity.wins[win.key];
  const share = wins / sensitivity.total;
  let trust = "It depends on which criteria you care about most, so explain why you chose these importance settings.";
  if (share === 1) trust = "The winner stays the same whatever importance you give each criterion.";
  else if (share >= 0.8) trust = "The winner rarely changes when the importance settings do.";

  return (
    <section id="final-verdict" className={`panel final-verdict ${tie ? "" : `slot-${win.slot}`}`}>
      <div className="final-main">
        <h2>Final verdict</h2>
        <p className="final-title">{title}</p>
        <p className="final-reason">{reason}</p>
        <p className="about">Based on your scores for this one question, not on how good each model is overall.</p>
      </div>
      <dl>
        <div>
          <dt>Closeness to the ideal</dt>
          <dd>{scores[win.key].cc.toFixed(3)} <span>vs {scores[lose.key].cc.toFixed(3)}</span></dd>
          <p>{tie ? "There is no gap between them." : `A lead of ${size.toFixed(3)} on a scale from 0 to 1.`}</p>
        </div>
        {!tie && (
          <div>
            <dt>Importance settings won</dt>
            <dd>{wins} <span>of {sensitivity.total}</span></dd>
            <p>{trust}</p>
          </div>
        )}
      </dl>
    </section>
  );
}

const tfn = (t) => `(${[t.l, t.m, t.u].map((v) => v.toFixed(3)).join(", ")})`;

function Method({ models, results }) {
  const { scores, weights, explanation } = results;
  const heads = models.map((m) => <th key={m.key} scope="col" className={`slot-${m.slot}`}>{m.name}</th>);
  return (
    <section className="panel method">
      <h2>The calculation, step by step</h2>
      <p className="about">Fuzzy TOPSIS, adapted from Chen (2000), with the numbers behind the current result.</p>
      <ol>
        <li>
          <h3>Turn each rating into a triangular fuzzy number</h3>
          <p>A rating r becomes (max(0, x − 0.25), x, min(1, x + 0.25)), where x = (r − 1) ÷ 4.</p>
          <div className="table"><table>
            <thead><tr><th scope="col">Criterion</th>{heads}</tr></thead>
            <tbody>{explanation.criterion_breakdown.map((row) => (
              <tr key={row.criterion}>
                <th scope="row">{row.criterion}</th>
                {models.map((m) => <td key={m.key}>{LABELS[row.scores[m.key].rating]} <span>{tfn(scores[m.key].raw_tfns[row.criterion])}</span></td>)}
              </tr>
            ))}</tbody>
          </table></div>
        </li>
        <li>
          <h3>Weight each criterion by its importance</h3>
          <p>Each importance score is divided by the total, so the weights add up to 1. Every fuzzy number is then multiplied by its weight.</p>
          <div className="table"><table>
            <thead><tr><th scope="col">Criterion</th><th scope="col">Weight</th>{heads}</tr></thead>
            <tbody>{NAMES.map((n) => (
              <tr key={n}><th scope="row">{n}</th><td>{weights[n].toFixed(3)}</td>{models.map((m) => <td key={m.key}>{tfn(scores[m.key].weighted_tfns[n])}</td>)}</tr>
            ))}</tbody>
          </table></div>
        </li>
        <li>
          <h3>Measure the distance to the ideal and the worst case</h3>
          <p>The ideal (FPIS) earns the full weight on every criterion and the worst case (FNIS) earns 0. Vertex distances are added across the criteria.</p>
          <div className="table"><table>
            <thead><tr><th scope="col">Distance</th>{heads}</tr></thead>
            <tbody>
              <tr><th scope="row">To the ideal, d⁺</th>{models.map((m) => <td key={m.key}>{scores[m.key].d_plus.toFixed(4)}</td>)}</tr>
              <tr><th scope="row">From the worst, d⁻</th>{models.map((m) => <td key={m.key}>{scores[m.key].d_minus.toFixed(4)}</td>)}</tr>
            </tbody>
          </table></div>
        </li>
        <li>
          <h3>Rank by closeness coefficient</h3>
          <p>CC = d⁻ ÷ (d⁻ + d⁺). The higher value ranks first.</p>
          <div className="final">
            {models.map((m) => {
              const s = scores[m.key];
              return (
                <p key={m.key} className={`slot-${m.slot}`}>
                  <span>{m.name}</span>
                  {s.d_minus.toFixed(4)} ÷ ({s.d_minus.toFixed(4)} + {s.d_plus.toFixed(4)}) = <b>{s.cc.toFixed(4)}</b>
                </p>
              );
            })}
          </div>
        </li>
      </ol>
    </section>
  );
}
