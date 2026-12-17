export const CRITERIA = [
  { name: "Relevance", desc: "Does it answer the question?" },
  { name: "Accuracy", desc: "Are the facts right?" },
  { name: "Completeness", desc: "Does it cover the topic?" },
  { name: "Clarity", desc: "Is it easy to follow?" },
];

export const LABELS = { 1: "Very poor", 2: "Poor", 3: "Fair", 4: "Good", 5: "Very good" };

export const GROQ_MODELS = [
  { id: "openai/gpt-oss-120b", name: "GPT-OSS 120B" },
  { id: "openai/gpt-oss-20b", name: "GPT-OSS 20B" },
  { id: "qwen/qwen3.6-27b", name: "Qwen 3.6 27B" },
];

export const GEMINI_MODELS = [
  { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash" },
  { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash" },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
];
