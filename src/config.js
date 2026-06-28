// src/config.js — all configuration comes from environment variables.
// Nothing here is secret in code; secrets live in the PM2 ecosystem env.

export const config = {
  port: Number(process.env.PORT || 3004),
  business: {
    name: process.env.BUSINESS_NAME || "Fade & Co. Barbers",
    kind: process.env.BUSINESS_KIND || "barber shop",
    timezone: process.env.BUSINESS_TZ || "Europe/London",
    // a short line the assistant uses to set tone / policies
    notes: process.env.BUSINESS_NOTES || "Walk-ins welcome when slots are free. Please arrive 5 minutes early.",
  },
  ai: {
    mode: (process.env.AI_MODE || "openai").toLowerCase(),
    keys: {
      openai: process.env.AI_OPENAI_KEY || process.env.OPENAI_API_KEY || "",
      claude: process.env.AI_CLAUDE_KEY || process.env.ANTHROPIC_API_KEY || "",
      gemini: process.env.AI_GEMINI_KEY || process.env.GEMINI_API_KEY || "",
    },
    models: {
      openai: process.env.AI_OPENAI_MODEL || "gpt-4o",
      claude: process.env.AI_CLAUDE_MODEL || "claude-3-5-sonnet-latest",
      gemini: process.env.AI_GEMINI_MODEL || "gemini-1.5-flash",
    },
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 15000),
  },
  altegio: {
    partnerToken: process.env.ALTEGIO_PARTNER_TOKEN || "",
    userToken: process.env.ALTEGIO_USER_TOKEN || "",
    companyId: process.env.ALTEGIO_COMPANY_ID || "",
    baseUrl: process.env.ALTEGIO_BASE_URL || "https://api.alteg.io/api/v1",
  },
};

// live Altegio only when we have a partner token + company id; otherwise demo data
export const altegioLive = () => !!(config.altegio.partnerToken && config.altegio.companyId);

export function aiConfig() {
  const mode = ["openai", "claude", "gemini"].includes(config.ai.mode) ? config.ai.mode : "openai";
  return { mode, enabled: !!config.ai.keys[mode], model: config.ai.models[mode] };
}
