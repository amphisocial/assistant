// public/app.js — chat UI + optional browser voice (no extra infra).
const $ = (s) => document.querySelector(s);
const messagesEl = $("#messages");
const inputEl = $("#input");
const sendEl = $("#send");
const hintEl = $("#hint");
const sessionId = "web_" + Math.random().toString(36).slice(2);
let voiceOn = false;

function bubble(text, cls) {
  const d = document.createElement("div");
  d.className = "msg " + cls;
  d.textContent = text;
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return d;
}
function typing() {
  const d = document.createElement("div");
  d.className = "typing";
  d.innerHTML = "<span>●</span><span>●</span><span>●</span>";
  messagesEl.appendChild(d);
  messagesEl.scrollTop = messagesEl.scrollHeight;
  return d;
}

async function loadMeta() {
  try {
    const m = await (await fetch("/api/meta")).json();
    $("#bizname").textContent = m.business || "Booking assistant";
    $("#sub").textContent = `Booking assistant for ${m.business}`;
    document.title = `${m.business} — booking assistant`;
    const aiTxt = m.aiEnabled ? `AI: ${m.aiMode}` : "AI: not configured (keyword)";
    $("#mode").textContent = `· ${aiTxt} · Altegio: ${m.altegio}`;
    $("#metaline").textContent = `${m.aiMode}${m.aiModel ? " (" + m.aiModel + ")" : ""} · Altegio ${m.altegio} mode`;
    if (m.altegio === "demo") hintEl.textContent = "Demo mode — sample services & times. Add Altegio credentials to go live.";
    bubble(`Hi! I'm the booking assistant for ${m.business}. How can I help — a haircut, beard trim, or something else?`, "bot");
  } catch {
    bubble("Hi! How can I help you book today?", "bot");
  }
}

async function send(text) {
  text = (text ?? inputEl.value).trim();
  if (!text) return;
  bubble(text, "me");
  inputEl.value = "";
  sendEl.disabled = true;
  const t = typing();
  try {
    const r = await fetch("/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, message: text }),
    });
    const d = await r.json();
    t.remove();
    if (d.error) { bubble("⚠ " + d.error, "err"); }
    else { const b = bubble(d.reply, d.booked ? "bot booked" : "bot"); if (voiceOn) speak(d.reply); }
  } catch (e) {
    t.remove(); bubble("⚠ Network error: " + e.message, "err");
  } finally {
    sendEl.disabled = false; inputEl.focus();
  }
}

// ---- quick replies ----
document.querySelectorAll(".pill").forEach((p) => p.onclick = () => send(p.dataset.q));
sendEl.onclick = () => send();
inputEl.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });

// ---- browser voice (Web Speech API) ----
const synth = window.speechSynthesis;
function speak(text) {
  if (!synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.02; u.pitch = 1;
  synth.speak(u);
}
$("#voice").onclick = () => {
  voiceOn = !voiceOn;
  $("#voice").classList.toggle("on", voiceOn);
  $("#voice").textContent = voiceOn ? "🔊 Voice on" : "🔊 Voice off";
  if (!voiceOn && synth) synth.cancel();
};

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const micEl = $("#mic");
if (SR) {
  const rec = new SR();
  rec.lang = "en-US"; rec.interimResults = false; rec.maxAlternatives = 1;
  let listening = false;
  micEl.onclick = () => { listening ? rec.stop() : rec.start(); };
  rec.onstart = () => { listening = true; micEl.classList.add("live"); };
  rec.onend = () => { listening = false; micEl.classList.remove("live"); };
  rec.onresult = (e) => { const t = e.results[0][0].transcript; inputEl.value = t; send(t); };
  rec.onerror = () => { listening = false; micEl.classList.remove("live"); };
} else {
  micEl.style.display = "none";
}

loadMeta();
