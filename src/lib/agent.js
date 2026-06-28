// src/lib/agent.js — turns a customer message into a helpful reply, using the
// AI to decide when to look up services/staff/slots and when to book.
//
// Provider-agnostic "tools": the model replies with ONE JSON object describing
// the next step. We execute data tools server-side and loop the result back so
// the model can keep going. This works the same on OpenAI, Claude, and Gemini.
import { chat } from "./ai.js";
import { listServices, listStaff, listTimes, createBooking } from "./altegio.js";
import { config } from "../config.js";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: config.business.timezone }); // YYYY-MM-DD

function systemPrompt() {
  const b = config.business;
  return `You are the friendly booking assistant for ${b.name}, a ${b.kind}. Today is ${today()} (${b.timezone}).
${b.notes}

You help customers book appointments in a warm, concise, natural way — like a great front-desk person texting back. Keep replies short (1-3 sentences). Never invent services, staff, prices, or open times; always use a tool to look them up first.

Respond with EXACTLY ONE JSON object and nothing else. Shapes:
- Talk to the customer:        {"action":"reply","message":"..."}
- List bookable services:      {"action":"list_services"}
- List staff (optionally for a service): {"action":"list_staff"}
- Find open times:             {"action":"find_slots","staff_id":"<id or empty for any>","date":"YYYY-MM-DD","service_id":"<id>"}
- Create the booking:          {"action":"book","service_id":"<id>","staff_id":"<id>","datetime":"YYYY-MM-DD HH:MM:00","name":"<full name>","phone":"<phone>"}

Rules:
- Map what the customer says to a real service/staff id from tool results. If something is ambiguous, ask.
- Before calling "book" you MUST have: service, a chosen time, the customer's name, and phone number. If any is missing, "reply" to ask for it.
- After a successful booking, "reply" confirming the service, staff, day and time.
- If no staff preference, you may pass an empty staff_id to find_slots and pick an available staff member.
- Be efficient: don't list everything unless helpful; suggest a couple of good options.`;
}

const TOOL_ACTIONS = new Set(["list_services", "list_staff", "find_slots", "book"]);

function parseAction(text) {
  if (!text) return null;
  // tolerate code fences / stray prose around the JSON
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

async function runTool(act) {
  switch (act.action) {
    case "list_services": {
      const s = await listServices();
      return { services: s.map((x) => ({ id: x.id, name: x.name, price: x.price, durationMin: x.durationMin })) };
    }
    case "list_staff": {
      const s = await listStaff();
      return { staff: s.map((x) => ({ id: x.id, name: x.name })) };
    }
    case "find_slots": {
      const date = act.date || today();
      const staff = await listStaff();
      let staffId = act.staff_id;
      if (!staffId) staffId = staff[0]?.id; // "any" -> first available staff
      const slots = await listTimes(staffId, date, act.service_id);
      const who = staff.find((x) => String(x.id) === String(staffId));
      return { date, staff_id: staffId, staff_name: who?.name || null, slots: slots.slice(0, 12) };
    }
    case "book": {
      const rec = await createBooking({
        serviceId: act.service_id, staffId: act.staff_id, datetime: act.datetime,
        name: act.name, phone: act.phone,
      });
      return { booked: true, confirmation: rec.id, datetime: rec.datetime, demo: !!rec.demo };
    }
    default:
      return { error: "unknown tool" };
  }
}

// history: [{role:'user'|'assistant', content}], returns { reply, steps }
export async function respond(history) {
  const messages = [{ role: "system", content: systemPrompt() }, ...history];
  const steps = [];
  for (let i = 0; i < 6; i++) {
    const { text } = await chat(messages, { json: true });
    const act = parseAction(text);
    if (!act || act.action === "reply" || !TOOL_ACTIONS.has(act.action)) {
      return { reply: (act && act.message) || text || "Sorry, could you say that again?", steps };
    }
    let result;
    try { result = await runTool(act); }
    catch (e) { result = { error: String(e.message || e) }; }
    steps.push({ action: act.action, result });
    // feed the tool result back to the model and let it continue
    messages.push({ role: "assistant", content: JSON.stringify(act) });
    messages.push({ role: "user", content: "TOOL_RESULT " + JSON.stringify(result) + "\nContinue. Respond with one JSON object." });
  }
  return { reply: "Let me get a team member to help you finish that booking.", steps };
}
