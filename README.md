# Athena Concierge

A conversational **booking assistant** for the Athena AI suite. It chats with
customers like a great front-desk person — understands what they want, looks up
real services, staff and open times, and writes the appointment straight into
**Altegio**. It runs in **demo mode** out of the box, then goes live the moment
you add Altegio credentials. One simple HTTP endpoint lets you plug it into a web
widget, WhatsApp, or Instagram.

## How it works

```
customer message ──▶ POST /api/chat ──▶ AI agent ──▶ Altegio tools ──▶ reply
                                         (openai|claude|gemini)   (services, staff,
                                                                   times, book_record)
```

The AI decides when to look things up and when to book. It never invents services
or times — it always calls Altegio first. Before booking it collects the service,
a chosen time, the customer's name and phone, then confirms.

## Quick start (local)

```bash
npm install
node src/server.js          # http://localhost:3004  (demo mode)
```

Open the page and chat. With no AI key the page loads but replies need a key
(see below) — the demo **catalog** at `/api/catalog` works without one.

## Configuration (environment variables)

**AI provider** (same pattern as the other Athena apps):

| AI_MODE | Key                | Model var (optional) | Default                  |
|---------|--------------------|----------------------|--------------------------|
| openai  | `AI_OPENAI_KEY`    | `AI_OPENAI_MODEL`    | gpt-4o                   |
| claude  | `AI_CLAUDE_KEY`    | `AI_CLAUDE_MODEL`    | claude-3-5-sonnet-latest |
| gemini  | `AI_GEMINI_KEY`    | `AI_GEMINI_MODEL`    | gemini-1.5-flash         |

If the provider call fails, the **exact** error (bad key, expired token, network)
is returned from `/api/chat` so it's easy to diagnose.

**Altegio** (leave unset to stay in demo mode):

```
ALTEGIO_PARTNER_TOKEN   # Bearer token from the Altegio Marketplace
ALTEGIO_USER_TOKEN      # optional; only needed for some methods
ALTEGIO_COMPANY_ID      # your location/branch id
```

**Business voice:**

```
BUSINESS_NAME="Fade & Co. Barbers"
BUSINESS_KIND="barber shop"
BUSINESS_TZ="Europe/London"
BUSINESS_NOTES="Walk-ins welcome when slots are free. Arrive 5 minutes early."
```

When `ALTEGIO_PARTNER_TOKEN` + `ALTEGIO_COMPANY_ID` are present the adapter calls
the live booking API:
`book_services`, `book_staff`, `book_times/{company}/{staff}/{date}`, and
`POST book_record/{company}`. Confirm wiring at `GET /api/catalog` (it reports
`"mode":"live"` and your real services).

## Endpoints

- `GET  /api/meta`     — business + AI + Altegio status (no secrets)
- `GET  /api/catalog`  — services & staff (handy to verify Altegio)
- `POST /api/chat`     — `{ sessionId, message }` → `{ reply, booked }`
- `GET  /healthz`      — health probe
- `/`                  — branded web chat (optional browser voice)

## Plugging into your channels

Everything funnels through `POST /api/chat`. Keep a stable `sessionId` per
customer (e.g. their phone number or IG handle) so the conversation has memory.

**WhatsApp** (via Twilio, 360dialog, or WhatsApp Cloud API): point the inbound
webhook at a tiny relay that forwards the text:

```js
// pseudo-relay for an inbound WhatsApp message
const r = await fetch("https://assistant.athenabot.ai/api/chat", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ sessionId: from /* customer's number */, message: text }),
}).then(r => r.json());
await sendWhatsApp(from, r.reply);
```

**Instagram** (Messaging API / Manychat external request): same shape — forward
the message text with the sender id as `sessionId`, reply with `r.reply`.

**Website:** the page at `/` already is the widget; embed it in an iframe, or copy
`public/app.js`'s `fetch("/api/chat")` pattern into your own front end.

The human can always take over: the assistant only books when it has the full
details, and you keep using Altegio exactly as today.

## Deploy on EC2 (matches the athenabot.ai pattern)

```bash
# on the server
cd /opt/apps && git clone <repo> assistant && cd assistant
npm install --omit=dev
```

Add to the PM2 ecosystem (`/opt/apps/athena/deploy/ecosystem.config.js`):

```js
{
  name: "assistant",
  cwd: "/opt/apps/assistant",
  script: "src/server.js",
  env: {
    PORT: 3004,
    BUSINESS_NAME: "Fade & Co. Barbers",
    AI_MODE: "openai",
    AI_OPENAI_KEY: "sk-...",
    // ALTEGIO_PARTNER_TOKEN: "...", ALTEGIO_COMPANY_ID: "..."
  }
}
```

```bash
pm2 start /opt/apps/athena/deploy/ecosystem.config.js --only assistant
pm2 save
```

nginx server block (TLS via your existing certbot flow), see `deploy/nginx-assistant.conf`:

```
server {
  server_name assistant.athenabot.ai;
  location / { proxy_pass http://127.0.0.1:3004; proxy_set_header Host $host; }
}
```

Route53: add an `A` record for `assistant` (or rely on the `*` wildcard already
pointing at your Elastic IP), then run certbot for the new hostname.

> Note: `pm2 restart` reuses the old environment. After editing env vars use
> `pm2 restart assistant --update-env` (or delete + start) so changes take effect.

## Notes & next steps

- Sessions are in-memory (evicted after 2h idle). For multiple PM2 instances or
  persistence across restarts, back them with Redis — the store is isolated in
  `src/server.js`.
- The agent caps tool steps per turn (no runaway loops) and falls back to
  "let me get a team member" if it can't finish.
