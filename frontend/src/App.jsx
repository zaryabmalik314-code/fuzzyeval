import { useState, useEffect, useRef } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { KeyRound, LoaderCircle, TriangleAlert, X } from "lucide-react";
import FuzzyPlot from "./FuzzyPlot";
import { liveScore } from "./fuzzy";
import { SAMPLE_PROMPT, SAMPLE_RESPONSES } from "./sample";
import "./App.css";

const API = "/api";

const CRITERIA = [
  { name: "Relevance", desc: "Does it answer what was asked?" },
  { name: "Accuracy", desc: "Are the facts right?" },
  { name: "Completeness", desc: "Does it cover the whole topic?" },
  { name: "Clarity", desc: "Is it easy to follow?" },
];

const LABELS = { 1: "Very poor", 2: "Poor", 3: "Fair", 4: "Good", 5: "Very good" };

const GROQ_MODELS = [
  { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B" },
  { id: "openai/gpt-oss-20b", name: "GPT-OSS 20B" },
  { id: "qwen/qwen3.6-27b", name: "Qwen 3.6 27B" },
];

const GEMINI_MODELS = [
  { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" },
  { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash" },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
];

const STEPS = [
  { id: "input", name: "Ask" },
  { id: "responses", name: "Read" },
  { id: "evaluate", name: "Rate" },
  { id: "results", name: "Result" },
];

const PROVIDERS = { groq: "Groq", gemini: "Gemini" };

// model_name is the key the API ranks by; this is only what people see.
const displayName = (r) =>
  [...GROQ_MODELS, ...GEMINI_MODELS].find((m) => m.id === r.model_id)?.name || r.model_name;

// Never show the raw error: it can contain the request URL.
function explainError(r) {
  const who = PROVIDERS[r.provider] || "The model";
  const status = Number(/\b([45]\d\d)\b/.exec(r.error)?.[1]);
  if (status === 400 || status === 401 || status === 403) return `${who} rejected the request. Check your ${who} API key.`;
  if (status === 404) return `${who} doesn't offer ${displayName(r)} to this key. Pick another model.`;
  if (status === 429) return `${who} rate limit reached. Wait a minute, then try again.`;
  if (status >= 500) return `${who} is having problems right now. Try again shortly.`;
  return `${who} didn't return an answer. Try again, or pick another model.`;
}

function App() {
  const [groqKey, setGroqKey] = useState(() => localStorage.getItem("groq_key") || "");
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem("gemini_key") || "");
  const [groqModel, setGroqModel] = useState("openai/gpt-oss-120b");
  const [geminiModel, setGeminiModel] = useState("gemini-3.8-flash");

  const [step, setStep] = useState("input");
  const [prompt, setPrompt] = useState("");
  const [responses, setResponses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ratings, setRatings] = useState({});
  const [weights, setWeights] = useState([5, 4, 3, 3]);
  const [results, setResults] = useState(null);

  const mainRef = useRef(null);
  const keysRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => { localStorage.setItem("groq_key", groqKey); }, [groqKey]);
  useEffect(() => { localStorage.setItem("gemini_key", geminiKey); }, [geminiKey]);

  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [step]);

  const isSample = responses.some((r) => r.sample);
  const stepIndex = STEPS.findIndex((s) => s.id === step);
  const slotOf = (modelName) => {
    const r = responses.find((x) => x.model_name === modelName);
    return r?.provider === "gemini" || r?.model_id === "sample-b" ? "b" : "a";
  };
  const nameOf = (modelName) => {
    const r = responses.find((x) => x.model_name === modelName);
    return r ? displayName(r) : modelName;
  };

  // Where the red and blue halves meet, as a percentage from the left.
  const seam = (() => {
    if (responses.length === 1) return slotOf(responses[0].model_name) === "a" ? 88 : 12;
    if (step === "evaluate") {
      const [a, b] = responses.map((r) => liveScore(ratings[r.model_name], weights));
      return 50 + (a - b) * 45;
    }
    if (step === "results" && results) {
      if (!results.explanation.separability?.cc_difference) return 50;
      return slotOf(results.ranking[0]) === "a" ? 93 : 7;
    }
    return 50;
  })();

  const openResponses = (list) => {
    setResponses(list);
    setRatings(Object.fromEntries(list.map((r) => [r.model_name, [3, 3, 3, 3]])));
    setResults(null);
    setStep("responses");
  };

  const handleQuery = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) { setError("Write a prompt first."); return; }
    if (!groqKey || !geminiKey) { keysRef.current.showModal(); return; }
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${API}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          groq_api_key: groqKey,
          gemini_api_key: geminiKey,
          groq_model: groqModel,
          gemini_model: geminiModel,
        }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      const failed = data.responses.filter((r) => r.error);
      const valid = data.responses.filter((r) => !r.error);
      if (failed.length) setError(failed.map(explainError).join("\n"));
      if (valid.length) openResponses(valid);
    } catch { setError("Couldn't reach FuzzyEval. Check your connection, then try again."); }
    finally { setLoading(false); }
  };

  const openSample = () => {
    setError(null);
    setPrompt(SAMPLE_PROMPT);
    openResponses(SAMPLE_RESPONSES);
  };

  const handleEvaluate = async () => {
    setLoading(true); setError(null);
    try {
      const res = await fetch(`${API}/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ratings,
          criteria_weights: weights,
          criteria_names: CRITERIA.map((c) => c.name),
        }),
      });
      if (!res.ok) throw new Error();
      setResults(await res.json());
      setStep("results");
    } catch { setError("Couldn't rank the answers. Your ratings are still here, so try again."); }
    finally { setLoading(false); }
  };

  const updateRating = (model, idx, val) => {
    setRatings((p) => ({ ...p, [model]: p[model].map((v, i) => (i === idx ? val : v)) }));
  };
  const updateWeight = (idx, val) => {
    setWeights((p) => p.map((v, i) => (i === idx ? val : v)));
  };
  const goTo = (next) => { setError(null); setStep(next); };
  const reset = () => {
    if (isSample) setPrompt("");
    setResponses([]); setRatings({}); setResults(null); goTo("input");
  };

  return (
    <div className="app" style={{ "--seam": `${seam}%` }}>
      <div className="arena" aria-hidden="true"><i className="side-a" /><i className="seam" /><i className="side-b" /></div>

      <header className="header">
        <span className="brand">FuzzyEval</span>
        <ol className="steps" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s.id} aria-current={i === stepIndex ? "step" : undefined}>{s.name}</li>
          ))}
        </ol>
        <button type="button" className="keys-button" onClick={() => keysRef.current.showModal()}>
          <KeyRound size={18} aria-hidden="true" />API keys
        </button>
      </header>

      {error && (
        <div className="error" role="alert">
          <TriangleAlert size={22} aria-hidden="true" />
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss message"><X size={20} /></button>
        </div>
      )}

      <main ref={mainRef} tabIndex={-1} className={`step-${step}`}>
        {step === "input" && (
          <>
            <div className="faceoff">
              <Fighter slot="a" maker="Groq" models={GROQ_MODELS} model={groqModel} onModel={setGroqModel} />
              <span className="vs" aria-hidden="true">vs</span>
              <Fighter slot="b" maker="Google" models={GEMINI_MODELS} model={geminiModel} onModel={setGeminiModel} />
            </div>
            <form className="sheet ask" onSubmit={handleQuery}>
              <h1><label htmlFor="prompt">Give them the same question</label></h1>
              <textarea id="prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={5000}
                placeholder="Explain quantum computing in simple terms" />
              <div className="actions">
                <button type="button" className="link" onClick={openSample} disabled={loading}>Try an example without keys</button>
                <button type="submit" className="btn" disabled={loading}>
                  {loading && <LoaderCircle className="spin" size={20} aria-hidden="true" />}
                  {loading ? "Waiting for both answers" : "Start the match"}
                </button>
              </div>
            </form>
          </>
        )}

        {step === "responses" && (
          <>
            <div className="title">
              <h1>{responses.length > 1 ? "Read both answers" : "Only one answer came back"}</h1>
              <p>{prompt}</p>
              {isSample && <p className="small">These are sample answers written for this example, not real model output.</p>}
              {responses.length < 2 && <p className="small">Ranking needs two answers. Start over to fix the one that failed.</p>}
            </div>
            <AnswerPair responses={responses} slotOf={slotOf} />
            <div className="actions dock">
              <button type="button" className="btn ghost" onClick={reset}>Start over</button>
              {responses.length > 1 && <button type="button" className="btn" onClick={() => goTo("evaluate")}>Rate these answers</button>}
            </div>
          </>
        )}

        {step === "evaluate" && (
          <>
            <div className="title">
              <h1>Who did it better?</h1>
              <p>Score each answer from 1, very poor, to 5, very good. The better side takes more of the screen.</p>
            </div>

            <div className="sheet card">
              <div className="card-names" aria-hidden="true">
                {responses.map((r) => <span key={r.model_name} className={`slot-${slotOf(r.model_name)}`}>{displayName(r)}</span>)}
              </div>
              {CRITERIA.map((c, idx) => (
                <section key={c.name} className="round">
                  <div className="round-about">
                    <h2>{c.name}</h2>
                    <p>{c.desc}</p>
                    <label>
                      <span>Importance <b>{weights[idx]} of 5</b></span>
                      <input type="range" min={1} max={5} value={weights[idx]}
                        onChange={(e) => updateWeight(idx, parseInt(e.target.value))} />
                    </label>
                  </div>
                  {responses.map((r) => (
                    <fieldset key={r.model_name} className={`rating slot-${slotOf(r.model_name)}`}>
                      <legend>{displayName(r)} <span>{LABELS[ratings[r.model_name][idx]]}</span></legend>
                      <div className="scale">
                        {[1, 2, 3, 4, 5].map((v) => (
                          <label key={v}>
                            <input type="radio" name={`${c.name}-${r.model_name}`} checked={ratings[r.model_name][idx] === v}
                              onChange={() => updateRating(r.model_name, idx, v)} aria-label={`${v}, ${LABELS[v]}`} />
                            <span>{v}</span>
                          </label>
                        ))}
                      </div>
                      <p aria-hidden="true">{LABELS[ratings[r.model_name][idx]]}</p>
                    </fieldset>
                  ))}
                </section>
              ))}
            </div>

            <details className="reread">
              <summary>Read the answers again</summary>
              <AnswerPair responses={responses} slotOf={slotOf} />
            </details>

            <div className="actions dock">
              <button type="button" className="btn ghost" onClick={() => goTo("responses")}>Back</button>
              <button type="button" className="btn" onClick={handleEvaluate} disabled={loading}>
                {loading && <LoaderCircle className="spin" size={20} aria-hidden="true" />}
                {loading ? "Ranking" : "Call the winner"}
              </button>
            </div>
          </>
        )}

        {step === "results" && results && (
          <Results results={results} nameOf={nameOf} slotOf={slotOf} isSample={isSample}
            onRerate={() => goTo("evaluate")} onReset={reset} />
        )}
      </main>

      <footer className="footer">
        Ranked with fuzzy TOPSIS, adapted from Chen (2000), using triangular fuzzy numbers with a spread of 0.25.
      </footer>

      <dialog ref={keysRef} className="keys" aria-labelledby="keys-title">
        <form method="dialog">
          <h2 id="keys-title">Add your API keys</h2>
          <p>You need both to run a match. They’re saved in this browser and pass through this app’s server to Groq and Google when you send a question.</p>
          <label className="slot-a"><span>Groq key</span>
            <input type="password" value={groqKey} onChange={(e) => setGroqKey(e.target.value)} placeholder="gsk_..." autoComplete="off" /></label>
          <label className="slot-b"><span>Gemini key</span>
            <input type="password" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} placeholder="AI..." autoComplete="off" /></label>
          <button className="btn">Done</button>
        </form>
      </dialog>
    </div>
  );
}

// Breaks "Gemini 3.8 Flash" after the first word so names fill their half.
function BigName({ name }) {
  const [first, ...rest] = name.split(" ");
  return <>{first} <br />{rest.join(" ")}</>;
}

function Fighter({ slot, maker, models, model, onModel }) {
  return (
    <div className={`fighter fighter-${slot}`}>
      <span className="maker">{maker}</span>
      <strong><BigName name={models.find((m) => m.id === model).name} /></strong>
      <select value={model} onChange={(e) => onModel(e.target.value)} aria-label={`${maker} model`}>
        {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </div>
  );
}

function AnswerPair({ responses, slotOf }) {
  return (
    <div className="pair">
      {responses.map((r) => (
        <article key={r.model_name} className={`sheet answer slot-${slotOf(r.model_name)}`}>
          <h2>{displayName(r)}</h2>
          <Answer text={r.response_text} />
        </article>
      ))}
    </div>
  );
}

function Answer({ text }) {
  return (
    <div className="prose">
      <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{text}</Markdown>
    </div>
  );
}

function Results({ results, nameOf, slotOf, isSample, onRerate, onReset }) {
  const { explanation, scores, ranking, weights } = results;
  const [first, second] = ranking;
  const gap = explanation.separability?.cc_difference ?? 0;
  const tie = gap === 0;
  const verdict = gap < 0.05 ? "That is close to a tie." : gap < 0.15 ? "That is a moderate lead." : "That is a clear lead.";
  // Keep the two models in the same left and right order on every step.
  const models = [...ranking].sort((x, y) => slotOf(x).localeCompare(slotOf(y)));

  return (
    <>
      <div className={`verdict ${!tie && slotOf(first) === "b" ? "verdict-b" : ""}`}>
        <h1>{tie ? <>It’s <br />a tie</> : <><BigName name={nameOf(first)} /> wins</>}</h1>
        <p>
          {tie
            ? `Both answers scored ${scores[first].cc.toFixed(2)} out of 1.`
            : `It scored ${scores[first].cc.toFixed(2)} out of 1, against ${scores[second].cc.toFixed(2)} for ${nameOf(second)}. ${verdict}`}
        </p>
        {isSample && <p className="small">This ranks the sample answers, not real model output.</p>}
      </div>

      <section className="sheet">
        <h2>How close it was</h2>
        <ul className="legend">
          {models.map((m) => <li key={m} className={`slot-${slotOf(m)}`}>{nameOf(m)} <b>{scores[m].cc.toFixed(2)}</b></li>)}
        </ul>
        <FuzzyPlot label={models.map((m) => `${nameOf(m)} peaks at ${scores[m].aggregate_tfn.m.toFixed(2)} out of 1`).join(". ")}
          series={models.map((m) => ({ slot: slotOf(m), tfn: scores[m].aggregate_tfn }))} />
        <p className="note">Each peak is an answer’s overall rating. The more they overlap, the closer the call.</p>
      </section>

      <section className="sheet">
        <h2>How each rating counted</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th scope="col">Criterion</th><th scope="col">Share</th>{models.map((m) => <th scope="col" key={m}>{nameOf(m)}</th>)}</tr>
            </thead>
            <tbody>
              {explanation.criterion_breakdown.map((cb) => (
                <tr key={cb.criterion}>
                  <th scope="row">{cb.criterion}</th>
                  <td>{Math.round(cb.weight * 100)}%</td>
                  {models.map((m) => {
                    const { rating } = cb.scores[m];
                    return (
                      <td key={m} className={`slot-${slotOf(m)}`}>
                        <span className="pips" aria-hidden="true">{[1, 2, 3, 4, 5].map((v) => <i key={v} className={v <= rating ? "on" : ""} />)}</span>
                        {LABELS[rating]}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!tie && <p className="drivers">What counted most for {nameOf(first)}: {explanation.top_drivers.join(", then ")}.</p>}

      <details className="math">
        <summary>Show the maths</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th scope="col">Measure</th>{models.map((m) => <th scope="col" key={m}>{nameOf(m)}</th>)}</tr>
            </thead>
            <tbody>
              {[["Closeness coefficient (CC)", "cc"], ["Distance to the ideal (d⁺)", "d_plus"], ["Distance from the worst (d⁻)", "d_minus"], ["Centroid", "centroid"]].map(([label, key]) => (
                <tr key={key}><th scope="row">{label}</th>{models.map((m) => <td key={m}>{scores[m][key].toFixed(4)}</td>)}</tr>
              ))}
              <tr><th scope="row">Aggregate fuzzy number</th>{models.map((m) => <td key={m}>{tfnText(scores[m].aggregate_tfn)}</td>)}</tr>
              {Object.entries(weights).map(([name, w]) => (
                <tr key={name}><th scope="row">{name}, weighted by {w.toFixed(4)}</th>{models.map((m) => <td key={m}>{tfnText(scores[m].weighted_tfns[name])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      </section>

      <div className="actions dock">
        <button type="button" className="btn ghost" onClick={onRerate}>Change my ratings</button>
        <button type="button" className="btn" onClick={onReset}>New match</button>
      </div>
    </>
  );
}

const tfnText = (t) => `(${t.l.toFixed(3)}, ${t.m.toFixed(3)}, ${t.u.toFixed(3)})`;

export default App;
