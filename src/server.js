// src/server.js — Express server for Athena Concierge.
import express from "express";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { config, aiConfig } from "./config.js";
import { altegioMode, listServices, listStaff } from "./lib/altegio.js";
import { respond } from "./lib/agent.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: "256kb" }));
app.use(express.static(join(__dirname, "..", "public")));

// --- in-memory session store (swap for Redis/db in production) ---
const SESSIONS = new Map(); // sessionId -> { history:[], updated }
const MAX_TURNS = 24;
setInterval(() => { // evict idle sessions after 2h
  const cutoff = Date.now() - 2 * 3600 * 1000;
  for (const [k, v] of SESSIONS) if (v.updated < cutoff) SESSIONS.delete(k);
}, 600000).unref?.();

app.get("/healthz", (_req, res) => {
  const a = aiConfig();
  res.json({ ok: true, service: "athena-assistant", aiMode: a.mode, aiEnabled: a.enabled, altegio: altegioMode() });
});

app.get("/api/meta", (_req, res) => {
  const a = aiConfig();
  res.json({
    business: config.business.name, kind: config.business.kind,
    aiMode: a.mode, aiEnabled: a.enabled, aiModel: a.model,
    altegio: altegioMode(),
  });
});

// quick catalog peek (handy to confirm Altegio wiring)
app.get("/api/catalog", async (_req, res) => {
  try { res.json({ mode: altegioMode(), services: await listServices(), staff: await listStaff() }); }
  catch (e) { res.status(502).json({ error: String(e.message || e), mode: altegioMode() }); }
});

// the one endpoint every channel (web, WhatsApp bridge, IG bridge) calls
app.post("/api/chat", async (req, res) => {
  const sessionId = String(req.body?.sessionId || "").slice(0, 120) || ("s_" + Math.random().toString(36).slice(2));
  const message = String(req.body?.message || "").slice(0, 1000).trim();
  if (!message) return res.status(400).json({ error: "message is required." });

  const sess = SESSIONS.get(sessionId) || { history: [], updated: Date.now() };
  sess.history.push({ role: "user", content: message });
  if (sess.history.length > MAX_TURNS) sess.history = sess.history.slice(-MAX_TURNS);

  try {
    const { reply, steps } = await respond(sess.history);
    sess.history.push({ role: "assistant", content: reply });
    sess.updated = Date.now();
    SESSIONS.set(sessionId, sess);
    res.json({ sessionId, reply, booked: steps.some((s) => s.action === "book" && s.result?.booked) });
  } catch (e) {
    // surface the exact AI/provider/network error so it can be diagnosed
    res.status(502).json({ sessionId, error: String(e.message || e) });
  }
});

app.listen(config.port, () => {
  const a = aiConfig();
  console.log(`Athena Concierge on :${config.port} — ai=${a.mode}(${a.enabled}) altegio=${altegioMode()} business="${config.business.name}"`);
});
