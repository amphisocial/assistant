// src/lib/altegio.js — thin adapter over the Altegio booking API.
// Live when ALTEGIO_PARTNER_TOKEN + ALTEGIO_COMPANY_ID are set; otherwise a
// self-contained DEMO dataset so the assistant works before credentials exist.
//
// Live endpoints (public booking API):
//   GET  /book_services/{company}                      -> bookable services
//   GET  /book_staff/{company}                         -> bookable staff
//   GET  /book_times/{company}/{staff}/{date}          -> free time slots
//   POST /book_record/{company}                        -> create the appointment
// Auth header: "Authorization: Bearer <partner>[, User <user>]"
//              "Accept: application/vnd.api.v2+json"
import { config, altegioLive } from "../config.js";

const A = config.altegio;
function headers() {
  const auth = "Bearer " + A.partnerToken + (A.userToken ? ", User " + A.userToken : "");
  return { Authorization: auth, Accept: "application/vnd.api.v2+json", "Content-Type": "application/json" };
}
async function call(path, opts = {}) {
  const r = await fetch(A.baseUrl + path, { ...opts, headers: headers() });
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.success === false) {
    const msg = body?.meta?.message || body?.message || `${r.status} ${r.statusText}`;
    throw new Error("Altegio: " + msg);
  }
  return body.data ?? body;
}

/* ----------------------------- DEMO DATASET ----------------------------- */
const DEMO = {
  services: [
    { id: "svc_cut", name: "Haircut", price: 25, durationMin: 30 },
    { id: "svc_beard", name: "Beard Trim", price: 15, durationMin: 15 },
    { id: "svc_combo", name: "Haircut + Beard", price: 35, durationMin: 45 },
    { id: "svc_kids", name: "Kids Cut", price: 18, durationMin: 20 },
    { id: "svc_shave", name: "Hot Towel Shave", price: 30, durationMin: 30 },
  ],
  staff: [
    { id: "stf_marcus", name: "Marcus" },
    { id: "stf_dee", name: "Dee" },
    { id: "stf_sofia", name: "Sofia" },
  ],
  bookings: [],
};
// deterministic-ish free slots 9:00–17:30, minus a couple "taken" ones
function demoTimes(staffId, date) {
  const out = [];
  for (let h = 9; h < 18; h++) {
    for (const m of [0, 30]) {
      const taken = (h === 11 && m === 0) || (h === 15 && m === 30); // pretend busy
      if (taken) continue;
      const hh = String(h).padStart(2, "0"), mm = String(m).padStart(2, "0");
      out.push({ time: `${hh}:${mm}`, datetime: `${date} ${hh}:${mm}:00` });
    }
  }
  return out;
}

/* --------------------------- NORMALIZED API ----------------------------- */
export const altegioMode = () => (altegioLive() ? "live" : "demo");

export async function listServices() {
  if (!altegioLive()) return DEMO.services;
  const data = await call(`/book_services/${A.companyId}`);
  const services = data.services || data || [];
  return services.map((s) => ({
    id: String(s.id),
    name: s.title || s.name,
    price: s.price_min ?? s.cost ?? s.price ?? null,
    durationMin: s.seance_length ? Math.round(s.seance_length / 60) : null,
  }));
}

export async function listStaff() {
  if (!altegioLive()) return DEMO.staff;
  const data = await call(`/book_staff/${A.companyId}`);
  const staff = Array.isArray(data) ? data : (data.staff || []);
  return staff.filter((s) => !s.hidden).map((s) => ({ id: String(s.id), name: s.name }));
}

export async function listTimes(staffId, date, serviceId) {
  if (!altegioLive()) return demoTimes(staffId, date);
  const qs = serviceId ? `?service_ids[]=${encodeURIComponent(serviceId)}` : "";
  const data = await call(`/book_times/${A.companyId}/${encodeURIComponent(staffId)}/${encodeURIComponent(date)}${qs}`);
  const slots = Array.isArray(data) ? data : (data.slots || []);
  return slots.map((t) => ({ time: t.time, datetime: t.datetime || `${date} ${t.time}:00` }));
}

export async function createBooking({ serviceId, staffId, datetime, name, phone, email = "", comment = "" }) {
  if (!altegioLive()) {
    const id = "demo-" + (DEMO.bookings.length + 1001);
    DEMO.bookings.push({ id, serviceId, staffId, datetime, name, phone });
    return { id, datetime, demo: true };
  }
  const body = {
    phone, fullname: name, email, comment,
    appointments: [{ id: 0, services: [serviceId], staff_id: staffId, datetime }],
  };
  const data = await call(`/book_record/${A.companyId}`, { method: "POST", body: JSON.stringify(body) });
  const rec = Array.isArray(data) ? data[0] : data;
  return { id: rec?.record_id || rec?.id || "(created)", datetime, demo: false };
}
