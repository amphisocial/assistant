// src/lib/ai.js — provider-agnostic chat completion (openai | claude | gemini).
// chat(messages,{json}) returns the assistant text, or throws an Error whose
// message is the EXACT provider/network failure (bad key, expired token, etc.).
import { config, aiConfig } from "../config.js";

const TIMEOUT = config.ai.timeoutMs;
async function fetchT(url, opts) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(t); }
}
async function readErr(resp) {
  let body = "";
  try { body = await resp.text(); } catch { /* ignore */ }
  try { const j = JSON.parse(body); body = j?.error?.message || j?.error || j?.message || body; } catch { /* keep text */ }
  return `${resp.status} ${resp.statusText}${body ? " — " + String(body).slice(0, 300) : ""}`;
}

async function callOpenAI(key, model, messages, json) {
  const r = await fetchT("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({ model, temperature: 0.3, messages, ...(json ? { response_format: { type: "json_object" } } : {}) }),
  });
  if (!r.ok) throw new Error("OpenAI " + (await readErr(r)));
  const d = await r.json();
  return d.choices?.[0]?.message?.content || "";
}

async function callClaude(key, model, messages, json) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const turns = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
  const sys = system + (json ? "\nRespond ONLY with a single valid JSON object and nothing else." : "");
  const r = await fetchT("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 700, system: sys, messages: turns }),
  });
  if (!r.ok) throw new Error("Claude " + (await readErr(r)));
  const d = await r.json();
  return (d.content || []).filter((b) => b.type === "text").map((b) => b.text).join("") || "";
}

async function callGemini(key, model, messages, json) {
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n");
  const contents = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
  const r = await fetchT(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents,
      generationConfig: { temperature: 0.3, ...(json ? { responseMimeType: "application/json" } : {}) },
    }),
  });
  if (!r.ok) throw new Error("Gemini " + (await readErr(r)));
  const d = await r.json();
  return d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
}

// returns { text } on success, throws Error(exactMessage) on failure
export async function chat(messages, { json = false } = {}) {
  const cfg = aiConfig();
  if (!cfg.enabled) throw new Error(`No AI key configured for AI_MODE=${cfg.mode}. Set AI_${cfg.mode.toUpperCase()}_KEY.`);
  try {
    let text;
    if (cfg.mode === "claude") text = await callClaude(config.ai.keys.claude, cfg.model, messages, json);
    else if (cfg.mode === "gemini") text = await callGemini(config.ai.keys.gemini, cfg.model, messages, json);
    else text = await callOpenAI(config.ai.keys.openai, cfg.model, messages, json);
    return { text };
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error(`Network timeout after ${TIMEOUT}ms — no response from ${cfg.mode}.`);
    if (e && e.cause && e.cause.code) throw new Error(`${e.message} (${e.cause.code})`);
    throw e;
  }
}
