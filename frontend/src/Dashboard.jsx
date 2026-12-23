import { lazy, Suspense, useState } from "react";
import { LoaderCircle } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CRITERIA } from "./config";
import { CENTRES, GRADE_CENTRES, describe, inWords, triangle } from "./fuzzy";

const Surface = lazy(() => import("./Surface"));
const SHORT = ["VP", "P", "F", "G", "VG"];
const GRADE_SHORT = ["VP", "P−", "P", "F−", "F", "F+", "G", "G+", "VG"];
const STAGE_ORDER = ["substance", "delivery", "quality"];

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

export default function Dashboard({ system, models, scores, results, judging, isSample, onRate, onRestore, onStopJudging }) {
  return (
    <>
      <div className="dash">
        <div className="main">
          <Overview {...{ system, models, scores, results, judging, isSample, onStopJudging }} />
          {results && <Inference {...{ system, models, results }} />}
          <Answers models={models} />
          {results && <Checks {...{ models, results }} />}
        </div>
        <Scoring {...{ system, models, scores, judging, onRate, onRestore }} />
      </div>
      {results && <FinalVerdict {...{ system, models, results }} />}
    </>
  );
}

const rowId = (k, i) => `score-${k}-${i}`;

function goTo(id) {
  const row = document.getElementById(id);
  row.scrollIntoView({ block: "center" });
  row.querySelector("input").focus({ preventScroll: true, focusVisible: true });
}

function Overview({ system, models, scores, results, judging, isSample, onStopJudging }) {
  const working = judging.status === "working";
  const missing = CRITERIA.flatMap((c, i) =>
    models.flatMap((m, k) => (scores[k][i] === null ? [{ id: rowId(k, i), label: `${c.name}, ${m.name}` }] : [])));
  const left = missing.length;

  let title = left === 8 ? "Now score the answers" : `${left} ${left === 1 ? "score" : "scores"} to go`;
  let detail = "Set all 8 sliders and the fuzzy system picks the winner.";
  if (left === 0) {
    title = "Working out the winner";
    detail = "All 8 scores are in.";
  }
  if (working) {
    title = "Two AI judges are scoring";
    detail = "Each one scores both answers without knowing who wrote them. You can change any score afterwards.";
  }
  if (results) {
    const [a, b] = results.answers.map((r) => r.quality);
    title = results.winner === null ? "Too close to call" : `${models[results.winner].name} wins`;
    detail = results.winner === null
      ? "The fuzzy system gives both answers the same quality."
      : `Its quality is ${Math.max(a, b).toFixed(1)} out of 100, against ${Math.min(a, b).toFixed(1)}.`;
  }
  const points = results?.answers.map((r) => [r.stages.substance.output, r.stages.delivery.output, r.quality]);

  return (
    <section className="panel overview">
      <Suspense fallback={null}><Surface heights={system.surface} points={points} /></Suspense>
      <div className="verdict" aria-live="polite">
        <h1>{title}</h1>
        <p>{detail}</p>
        {working && (
          <p className="working"><LoaderCircle className="spin" size={22} aria-hidden="true" />
            <button type="button" className="btn next" onClick={onStopJudging}>Score them myself</button></p>
        )}
        {!working && left > 0 && <button type="button" className="btn next" onClick={() => goTo(missing[0].id)}>Next: {missing[0].label}</button>}
        {results && <button type="button" className="btn next" onClick={() => document.getElementById("final-verdict").scrollIntoView({ block: "center" })}>See the final verdict</button>}
        {isSample && <p className="sample">Example: the answers and their scores were written by hand, not by an AI.</p>}
      </div>
      <dl className="scores">
        {models.map((m, k) => (
          <div key={m.key} className={`slot-${m.slot}`}>
            <dt><i className="dot" />{m.name}</dt>
            {results && <dd>{results.answers[k].quality.toFixed(1)}</dd>}
            {results && <dd className="term">{results.answers[k].terms[0].term}</dd>}
          </div>
        ))}
      </dl>
      <p className="axis">Higher ground means better quality. Each answer stands where its scores put it.</p>
    </section>
  );
}

/** The five fuzzy sets, with each answer's score cutting through them. */
function Sets({ values, models, terms }) {
  return (
    <svg className="sets" viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true">
      {CENTRES.map((c, i) => <path key={terms[i]} d={`M${c - 25} 33L${c} 3L${c + 25} 33`} />)}
      {values.map((v, k) => v !== null && (
        <line key={models[k].key} className={`slot-${models[k].slot}`} x1={v * 10} x2={v * 10} y1="0" y2="34" />
      ))}
    </svg>
  );
}

function Scoring({ system, models, scores, judging, onRate, onRestore }) {
  const working = judging.status === "working";
  const edited = judging.scores && JSON.stringify(scores) !== JSON.stringify(judging.scores);
  const names = judging.judges.map((j) => j.name);
  let source = "Drag each slider from 0 to 10.";
  if (working) source = "Waiting for the AI judges.";
  if (judging.status === "done") source = names.length > 1 ? `Average of two AI judges: ${names.join(" and ")}. Drag to change.` : `Scored by ${names[0]}. The other judge didn’t answer. Drag to change.`;
  if (judging.status === "example") source = "Example scores. Drag one and watch the rules react.";
  if (edited) source = "You changed these scores.";
  return (
    <section className="panel scoring">
      <h2>Scores</h2>
      <p className="legend">{models.map((m) => <span key={m.key} className={`slot-${m.slot}`}><i className="dot" />{m.name}</span>)}</p>
      <p className="about">{source}</p>
      {edited && <button type="button" className="restore" onClick={onRestore}>{judging.status === "example" ? "Restore the example scores" : "Restore the AI scores"}</button>}
      {CRITERIA.map((c, i) => (
        <fieldset key={c.name} className="criterion" disabled={working}>
          <legend>{c.name}<span>{c.desc}</span></legend>
          <Sets values={scores.map((row) => row[i])} models={models} terms={system.terms} />
          {models.map((m, k) => {
            const value = scores[k][i];
            const words = value === null ? "Not scored" : inWords(describe(value * 10, system.terms));
            const set = (e) => onRate(k, i, Number(e.currentTarget.value));
            return (
              <div key={m.key} id={rowId(k, i)} className={`slider slot-${m.slot} ${value === null ? "unscored" : ""}`}>
                {/* A click on the resting position doesn't count as a change, so listen for it too. */}
                <input type="range" min="0" max="10" step="0.5" value={value ?? 5} onChange={set} onClick={value === null ? set : undefined}
                  style={{ "--fill": `${(value ?? 0) * 10}%` }} aria-label={`${c.name} of ${m.name}`} aria-valuetext={value === null ? words : `${value}, ${words}`} />
                <b>{value ?? "–"}</b>
                <span>{words}</span>
              </div>
            );
          })}
          {judging.judges.length > 0 && (
            <details>
              <summary>Why the judges gave these scores</summary>
              {models.map((m, k) => (
                <div key={m.key} className={`reasons slot-${m.slot}`}>
                  <h3>{m.name}</h3>
                  {judging.judges.map((j) => <p key={j.name}><b>{j.name}, {j.answers[k][i].score}:</b> {j.answers[k][i].reason || "No reason given."}</p>)}
                </div>
              ))}
            </details>
          )}
        </fieldset>
      ))}
    </section>
  );
}

const ruleText = (stage, r, { terms, grades }) =>
  `IF ${stage.inputs[0].toLowerCase()} is ${terms[r.first]} AND ${stage.inputs[1].toLowerCase()} is ${terms[r.second]} THEN ${stage.name.toLowerCase()} is ${grades[r.then]}`;

function Inference({ system, models, results }) {
  const [chosen, setChosen] = useState(null);
  const shown = chosen ?? results.winner ?? 0;
  const answer = results.answers[shown];
  const fired = STAGE_ORDER.reduce((n, id) => n + answer.stages[id].fired.length, 0);
  return (
    <section className={`panel inference slot-${models[shown].slot}`}>
      <div className="inference-head">
        <div>
          <h2>How the fuzzy system decided</h2>
          <p className="about">{fired} of its 75 rules fired for this answer. Lit cells are those rules, and the number is how strongly each one fired.</p>
        </div>
        <div className="switch" role="group" aria-label="Answer to explain">
          {models.map((m, k) => (
            <button key={m.key} type="button" className={`slot-${m.slot}`} aria-pressed={k === shown} onClick={() => setChosen(k)}><i className="dot" />{m.name}</button>
          ))}
        </div>
      </div>
      <div className="stages">
        {STAGE_ORDER.map((id) => <Stage key={id} stage={system.stages[id]} run={answer.stages[id]} system={system} />)}
      </div>
      <p className="about">{system.terms.map((t, i) => `${SHORT[i]} = ${t}`).join(", ")}. Plus and minus are the half steps between them. AND multiplies the two memberships, fired rules add up, and the dashed line is the centroid. This is an additive fuzzy system (Kosko), a family proven to be universal approximators.</p>
    </section>
  );
}

function Stage({ stage, run, system }) {
  const { terms } = system;
  const strength = (i, j) => run.fired.find((r) => r.first === i && r.second === j)?.strength;
  return (
    <div className="stage">
      <h3>{stage.name}<b>{run.output.toFixed(1)}</b></h3>
      <p className="stage-inputs">{stage.inputs[0]} {run.inputs[0].toFixed(0)} (down) and {stage.inputs[1].toLowerCase()} {run.inputs[1].toFixed(0)} (across)</p>
      <table className="rules">
        <thead><tr><td />{terms.map((t, j) => <th key={t} scope="col"><abbr title={t}>{SHORT[j]}</abbr></th>)}</tr></thead>
        <tbody>
          {[4, 3, 2, 1, 0].map((i) => (
            <tr key={i}>
              <th scope="row"><abbr title={terms[i]}>{SHORT[i]}</abbr></th>
              {stage.rules[i].map((then, j) => {
                const s = strength(i, j);
                return (
                  <td key={j} className={s ? "fired" : ""} style={{ "--level": then / 2, "--strength": s ?? 0 }} title={ruleText(stage, { first: i, second: j, then }, system)}>
                    {GRADE_SHORT[then]}{s && <span>{s.toFixed(2)}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <Output strengths={run.strengths} output={run.output} name={stage.name} />
      <p className="strongest">Strongest rule: {ruleText(stage, run.fired[0], system)}.</p>
      <p className="about">{stage.why}</p>
    </div>
  );
}

/** The combined output set and its centroid. The end sets reach past 0 and 100. */
function Output({ strengths, output, name }) {
  const points = Array.from({ length: 251 }, (_, i) => {
    const z = i / 2 - 12.5;
    return `${z} ${52 - 46 * strengths.reduce((sum, s, k) => sum + s * triangle(z, GRADE_CENTRES[k], 12.5), 0)}`;
  });
  return (
    <svg className="output" viewBox="-12.5 0 125 62" role="img" aria-label={`Combined output set for ${name.toLowerCase()}, centroid ${output.toFixed(1)}`}>
      {GRADE_CENTRES.map((c) => <path key={c} className="set" d={`M${c - 12.5} 52L${c} 6L${c + 12.5} 52`} />)}
      <path className="area" d={`M-12.5 52L${points.join("L")}L112.5 52Z`} />
      <line className="base" x1="-12.5" x2="112.5" y1="52" y2="52" />
      <line className="centroid" x1={output} x2={output} y1="1" y2="52" />
      {[0, 50, 100].map((t) => <text key={t} x={t} y="61">{t}</text>)}
    </svg>
  );
}

function Checks({ models, results }) {
  const [main, ...others] = results.methods;
  const name = (w) => (w === null ? "Tie" : models[w].name);
  const agree = others.filter((m) => m.winner === main.winner).length;
  const { wins, ties, total } = results.stability;
  const part = (n) => `${((100 * n) / total).toFixed(1)}%`;
  return (
    <div className="evidence">
      <section className="panel">
        <h2>Do other methods agree?</h2>
        <p className="about">{agree} of {others.length} other methods reach the same result from the same scores. Only the first row decides.</p>
        <div className="table"><table>
          <thead><tr><th scope="col">Method</th>{models.map((m) => <th key={m.key} scope="col" className={`slot-${m.slot}`}>{m.name}</th>)}<th scope="col">Winner</th></tr></thead>
          <tbody>{results.methods.map((m) => (
            <tr key={m.id}>
              <th scope="row">{m.name}</th>
              {m.values.map((v, k) => <td key={k}>{v.toFixed(1)}</td>)}
              <td className={m.winner === null ? "" : `winner slot-${models[m.winner].slot}`}>{name(m.winner)}</td>
            </tr>
          ))}</tbody>
        </table></div>
        <p className="about">Scales differ between methods, so compare across a row, not down a column.</p>
      </section>
      <section className="panel">
        <h2>What if the scores are slightly off?</h2>
        <p className="about">Every score is moved one point down, left alone, or moved one point up. That makes {total.toLocaleString("en")} combinations.</p>
        <div className="shares" role="img" aria-label={`${models[0].name} wins ${wins[0]}, ${models[1].name} wins ${wins[1]}, ${ties} ties`}>
          <i className={`slot-${models[0].slot}`} style={{ flexGrow: wins[0] }} /><i style={{ flexGrow: ties }} /><i className={`slot-${models[1].slot}`} style={{ flexGrow: wins[1] }} />
        </div>
        <ul className="share-list">
          {models.map((m, k) => <li key={m.key} className={`slot-${m.slot}`}><i className="dot" />{m.name} wins<b>{part(wins[k])}</b></li>)}
          <li><i className="dot" />Tie<b>{part(ties)}</b></li>
        </ul>
      </section>
    </div>
  );
}

function FinalVerdict({ system, models, results }) {
  const { winner, answers, stability, methods } = results;
  const tie = winner === null;
  const win = answers[winner ?? 0];
  const lose = answers[1 - (winner ?? 0)];
  const stage = (r, id) => r.stages[id].output;
  const share = stability.wins[winner ?? 0] / stability.total;
  const average = methods.find((m) => m.id === "average");

  let reason = "Both answers end at the same quality, so neither one is better by these rules.";
  if (!tie) {
    const lead = ["substance", "delivery"].map((id) => ({ id, gap: stage(win, id) - stage(lose, id) })).sort((p, q) => q.gap - p.gap);
    const say = ({ id }) => `${id} (${stage(win, id).toFixed(0)} against ${stage(lose, id).toFixed(0)})`;
    reason = `It won on ${say(lead[0])}`;
    if (lead[1].gap > 0.5) reason += ` and on ${say(lead[1])}.`;
    else if (lead[1].gap < -0.5) reason += `, which outweighed a weaker ${say(lead[1])}.`;
    else reason += ".";
  }
  let trust = "Small scoring changes can flip this, so treat it as a close call.";
  if (share >= 0.999) trust = "No one-point scoring error changes the winner.";
  else if (share >= 0.85) trust = "The winner rarely changes when scores are one point off.";

  return (
    <section id="final-verdict" className={`panel final-verdict ${tie ? "" : `slot-${models[winner].slot}`}`}>
      <div className="final-main">
        <h2>Final verdict</h2>
        <p className="final-title">{tie ? "It’s a tie" : `${models[winner].name} gave the better answer`}</p>
        <p className="final-reason">{reason}</p>
        {!tie && average.winner !== null && average.winner !== winner && (
          <p className="final-reason">A simple average would have picked {models[average.winner].name}. The rules judge the scores together instead of averaging them.</p>
        )}
        {!tie && <p className="final-rule">{ruleText(system.stages.quality, win.stages.quality.fired[0], system)}</p>}
        <p className="about">Based on this one question, not on how good each chatbot is overall.</p>
      </div>
      <dl>
        <div>
          <dt>Quality out of 100</dt>
          <dd>{win.quality.toFixed(1)} <span>vs {lose.quality.toFixed(1)}</span></dd>
          <p>In fuzzy terms: {inWords(win.terms)}.</p>
        </div>
        {!tie && (
          <div>
            <dt>Still wins if scores are one point off</dt>
            <dd>{(100 * share).toFixed(1)}%</dd>
            <p>{trust}</p>
          </div>
        )}
      </dl>
    </section>
  );
}
