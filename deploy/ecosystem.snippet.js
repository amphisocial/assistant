// Merge this object into the `apps: [...]` array of
// /opt/apps/athena/deploy/ecosystem.config.js
{
  name: "assistant",
  cwd: "/opt/apps/assistant",
  script: "src/server.js",
  env: {
    PORT: 3004,
    BUSINESS_NAME: "Fade & Co. Barbers",
    BUSINESS_KIND: "barber shop",
    BUSINESS_TZ: "Europe/London",
    // --- AI (pick one provider) ---
    AI_MODE: "openai",
    AI_OPENAI_KEY: "sk-REPLACE_ME",
    // AI_MODE: "claude",  AI_CLAUDE_KEY: "sk-ant-...",
    // AI_MODE: "gemini",  AI_GEMINI_KEY: "AIza...",
    // --- Altegio (leave blank for demo mode) ---
    ALTEGIO_PARTNER_TOKEN: "",
    ALTEGIO_USER_TOKEN: "",
    ALTEGIO_COMPANY_ID: ""
  }
}
