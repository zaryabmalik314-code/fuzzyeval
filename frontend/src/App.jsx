import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { KeyRound, LoaderCircle, Plus, TriangleAlert, X } from "lucide-react";
import Dashboard, { Answers } from "./Dashboard";
import { GEMINI_MODELS, GROQ_MODELS } from "./config";
import { EXAMPLES } from "./sample";
import "./App.css";

const Surface = lazy(() => import("./Surface"));
const API = "/api";
const PROVIDERS = { groq: "Groq", gemini: "Gemini" };
const UNSCORED = [[null, null, null, null], [null, null, null, null]];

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

async function post(path, body, signal) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const error = new Error(`API error: ${res.status}`);
    // The server words its own limit messages for people.
    if (res.status === 429) error.friendly = (await res.json().catch(() => ({}))).detail;
    throw error;
  }
  return res.json();
}

export default function App() {
  const [groqKey, setGroqKey] = useState(() => localStorage.getItem("groq_key") || "");
  const [geminiKey, setGeminiKey] = useState(() => localStorage.getItem("gemini_key") || "");
  const [saved, setSaved] = useState({ groq: false, gemini: false });
  const [groqModel, setGroqModel] = useState(GROQ_MODELS[0].id);
  const [geminiModel, setGeminiModel] = useState(GEMINI_MODELS[0].id);

  const [prompt, setPrompt] = useState("");
  const [models, setModels] = useState([]);
  const [isSample, setIsSample] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [system, setSystem] = useState(null);
  const [scores, setScores] = useState(UNSCORED);
  // Who suggested the scores: status is "off", "working", "done", "failed" or "example".
  const [judging, setJudging] = useState({ status: "off", scores: null, judges: [] });
  const judgeRequest = useRef(null);
  const [results, setResults] = useState(null);
  const keysRef = useRef(null);

  useEffect(() => {
    fetch(`${API}/system`).then((r) => (r.ok ? r.json() : Promise.reject())).then(setSystem)
      .catch(() => setError("Couldn't load the fuzzy system. Refresh the page to try again."));
  }, []);
  // Providers whose key is saved on the server need nothing from the visitor.
  useEffect(() => {
    fetch(`${API}/keys`).then((r) => (r.ok ? r.json() : null)).then((k) => { if (k) setSaved(k); }).catch(() => {});
  }, []);
  useEffect(() => { localStorage.setItem("groq_key", groqKey); }, [groqKey]);
  useEffect(() => { localStorage.setItem("gemini_key", geminiKey); }, [geminiKey]);

  // Run the inference on every change once everything is scored, dropping replies that arrive out of date.
  useEffect(() => {
    if (models.length < 2 || scores.flat().includes(null)) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      post("/evaluate", { scores }, request.signal)
        .then((r) => { setResults(r); setError(null); })
        .catch((e) => { if (e.name !== "AbortError") setError("Couldn't update the result. Change a score to try again."); });
    }, 60);
    return () => { clearTimeout(timer); request.abort(); };
  }, [models, scores]);

  const judge = async (question, answers) => {
    const request = new AbortController();
    judgeRequest.current = request;
    setJudging({ status: "working", scores: null, judges: [] });
    try {
      const found = await post("/judge", {
        prompt: question,
        answers,
        groq_api_key: saved.groq ? "" : groqKey,
        gemini_api_key: saved.gemini ? "" : geminiKey,
      }, request.signal);
      setScores(found.scores);
      setJudging({ status: "done", ...found });
    } catch (e) {
      if (request.signal.aborted) return;
      setJudging({ status: "failed", scores: null, judges: [] });
      setError(e.friendly || "The AI judges didn't return usable scores. Set the scores yourself with the sliders.");
    }
  };
  const stopJudging = () => {
    judgeRequest.current?.abort();
    setJudging({ status: "off", scores: null, judges: [] });
  };

  const open = (responses, example) => {
    const next = responses.map((r) => ({
      key: r.model_name,
      name: displayName(r),
      text: r.response_text,
      slot: r.provider === "gemini" || r.model_id === "sample-b" ? "b" : "a",
    }));
    setScores(example ? example.scores : UNSCORED);
    setJudging({ status: example ? "example" : "off", scores: example?.scores ?? null, judges: [] });
    setResults(null);
    setIsSample(Boolean(example));
    setModels(next);
    window.scrollTo(0, 0);
  };

  const run = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) { setError("Write a question first."); return; }
    if ((!saved.groq && !groqKey) || (!saved.gemini && !geminiKey)) { keysRef.current.showModal(); return; }
    setLoading(true);
    setError(null);
    try {
      const { responses } = await post("/query", {
        prompt: prompt.trim(),
        groq_api_key: saved.groq ? "" : groqKey,
        gemini_api_key: saved.gemini ? "" : geminiKey,
        groq_model: groqModel,
        gemini_model: geminiModel,
      });
      const failed = responses.filter((r) => r.error);
      const valid = responses.filter((r) => !r.error);
      if (failed.length) setError(failed.map(explainError).join("\n"));
      if (valid.length) open(valid, null);
      if (valid.length === 2) judge(prompt.trim(), valid.map((r) => r.response_text));
    } catch (e) {
      setError(e.friendly || "Couldn't reach FuzzyEval. Check your connection, then try again.");
    } finally {
      setLoading(false);
    }
  };

  const openExample = (example) => { setError(null); setPrompt(example.prompt); open(example.responses, example); };
  const reset = () => {
    if (isSample) setPrompt("");
    stopJudging();
    setModels([]);
    setResults(null);
    setError(null);
    window.scrollTo(0, 0);
  };
  const rate = (answer, i, v) => {
    setScores((p) => p.map((row, k) => (k === answer ? row.map((x, j) => (j === i ? v : x)) : row)));
  };

  const started = models.length > 0;
  const needsKeys = !saved.groq || !saved.gemini;

  return (
    <div className={started ? "app" : "app app-launch"}>
      <header className="top">
        <span className="brand"><img src="/favicon.svg" alt="" width="34" height="34" />FuzzyEval</span>
        {started && <p className="question" title={prompt}>{prompt}</p>}
        <div className="top-actions">
          {needsKeys && <button type="button" className="btn quiet" onClick={() => keysRef.current.showModal()}><KeyRound size={18} aria-hidden="true" /><span>API keys</span></button>}
          {started && <button type="button" className="btn" onClick={reset}><Plus size={19} aria-hidden="true" />New evaluation</button>}
        </div>
      </header>

      {error && (
        <div className="error" role="alert">
          <TriangleAlert size={21} aria-hidden="true" />
          <p>{error}</p>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss message"><X size={20} /></button>
        </div>
      )}

      <main>
        {!started && (
          <div className="launch">
            {system && <Suspense fallback={null}><Surface backdrop heights={system.surface} /></Suspense>}
            <h1>Which AI answered better? Let fuzzy logic decide.</h1>
            <p className="lead">Ask two chatbots the same question. AI judges score both answers, then a fuzzy inference system with 75 rules picks the best one and shows its reasoning.</p>
            <form className="composer" onSubmit={run}>
              <textarea aria-label="Your question" value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={5000}
                placeholder="Ask something, such as: explain quantum computing in simple terms" />
              <div className="composer-row">
                <ModelSelect slot="a" label="Groq model" models={GROQ_MODELS} value={groqModel} onChange={setGroqModel} />
                <ModelSelect slot="b" label="Gemini model" models={GEMINI_MODELS} value={geminiModel} onChange={setGeminiModel} />
                <button type="submit" className="btn primary" disabled={loading}>
                  {loading && <LoaderCircle className="spin" size={19} aria-hidden="true" />}
                  {loading ? "Waiting for both answers" : "Run evaluation"}
                </button>
              </div>
            </form>
            <div className="examples">
              <span>Or open an example:</span>
              {EXAMPLES.map((x) => <button key={x.id} type="button" className="demo" onClick={() => openExample(x)} disabled={loading}>{x.name}</button>)}
            </div>
          </div>
        )}

        {models.length === 1 && (
          <div className="single">
            <h1>Only one answer came back</h1>
            <p className="lead">Comparing needs two. Fix the problem above, then start a new evaluation.</p>
            <Answers models={models} />
          </div>
        )}

        {models.length === 2 && system && (
          <Dashboard {...{ system, models, scores, results, judging, isSample }}
            onRate={rate} onRestore={() => setScores(judging.scores)} onStopJudging={stopJudging} />
        )}
      </main>

      <dialog ref={keysRef} aria-labelledby="keys-title">
        <form method="dialog">
          <h2 id="keys-title">API keys</h2>
          <p>You need this to run an evaluation. It’s saved in this browser and passes through this app’s server to Groq and Google when you send a question.</p>
          {!saved.groq && <label>Groq<input type="password" value={groqKey} onChange={(e) => setGroqKey(e.target.value)} placeholder="gsk_..." autoComplete="off" /></label>}
          {!saved.gemini && <label>Gemini<input type="password" value={geminiKey} onChange={(e) => setGeminiKey(e.target.value)} placeholder="AI..." autoComplete="off" /></label>}
          <button className="btn primary">Done</button>
        </form>
      </dialog>
    </div>
  );
}

function ModelSelect({ slot, label, models, value, onChange }) {
  return (
    <label className={`model slot-${slot}`}>
      <i className="dot" />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
    </label>
  );
}
