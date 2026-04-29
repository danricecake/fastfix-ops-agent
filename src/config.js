function require_env(name, msg) {
  if (!process.env[name]) {
    console.error(`[config] ${msg || name + " is required"}`);
    process.exit(1);
  }
  return process.env[name];
}

const SERVICES = (process.env.SERVICES || "").split(",").filter(Boolean);
if (!SERVICES.length) {
  console.error("[config] SERVICES env var required");
  process.exit(1);
}

let REPO_MAP;
try {
  REPO_MAP = JSON.parse(process.env.REPO_MAP || "{}");
} catch {
  console.error("[config] REPO_MAP must be valid JSON");
  process.exit(1);
}

let APP_ENDPOINTS;
try {
  APP_ENDPOINTS = JSON.parse(process.env.APP_ENDPOINTS || "{}");
} catch {
  console.error("[config] APP_ENDPOINTS must be valid JSON");
  process.exit(1);
}

if (Object.keys(APP_ENDPOINTS).length > 0 && !process.env.OPS_AGENT_SECRET) {
  console.error("[config] OPS_AGENT_SECRET required when APP_ENDPOINTS is set");
  process.exit(1);
}

export const config = {
  services: SERVICES,
  repoMap: REPO_MAP,
  appEndpoints: APP_ENDPOINTS,
  opsAgentSecret: process.env.OPS_AGENT_SECRET || "",
  railwayToken: process.env.RAILWAY_API_TOKEN || "",
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  githubToken: process.env.GITHUB_TOKEN || "",
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: parseInt(process.env.SMTP_PORT || "587"),
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  smtpFrom: process.env.SMTP_FROM || "",
  alertEmail: process.env.ALERT_EMAIL || "",
  scanCron: process.env.SCAN_CRON || "0 6 * * *",
  scanSecret: process.env.SCAN_SECRET || "",
  autoMerge: process.env.AUTO_MERGE === "true",
  errorThreshold: parseInt(process.env.ERROR_THRESHOLD || "10"),
  dedupHours: parseInt(process.env.DEDUP_HOURS || "24"),
  dataDir: process.env.DATA_DIR || "/data",
  port: parseInt(process.env.PORT || "3000"),
};
