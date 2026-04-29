import express from "express";
import cron from "node-cron";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import { runScan, getStore } from "./scanner.js";

const isMain = process.argv[1] === fileURLToPath(import.meta.url);

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

if (!config.scanSecret) {
  console.warn("[server] WARNING: SCAN_SECRET is not set — POST /scan is disabled (returns 401)");
}

const app = express();

app.get("/", (req, res) => {
  res.json({ status: "ok", next_scan: config.scanCron });
});

app.get("/incidents", async (req, res) => {
  try {
    const store = await getStore();
    const rows = store.listIncidents(50);
    const html = `<html><body>
      <h2>FastFix Ops Incidents</h2>
      <table border="1" cellpadding="6">
        <tr><th>Fingerprint</th><th>Service</th><th>Source</th><th>Message</th><th>Count</th><th>Status</th><th>PR</th><th>Last Seen</th></tr>
        ${rows.map((r) => `<tr>
          <td>${esc(r.fingerprint)}</td><td>${esc(r.service_id)}</td><td>${esc(r.source)}</td>
          <td>${esc((r.message || "").slice(0, 80))}</td><td>${esc(r.count)}</td><td>${esc(r.status)}</td>
          <td>${r.pr_url ? `<a href="${esc(r.pr_url)}">PR</a>` : "-"}</td>
          <td>${esc(r.last_seen)}</td>
        </tr>`).join("")}
      </table>
    </body></html>`;
    res.send(html);
  } catch (e) {
    res.status(500).send("Error loading incidents");
  }
});

app.post("/scan", (req, res) => {
  const auth = req.headers.authorization || "";
  if (!config.scanSecret || auth !== `Bearer ${config.scanSecret}`) {
    return res.status(401).json({ error: "unauthorized" });
  }
  res.json({ status: "scan started" });
  runScan().catch((e) => console.error("[server] Scan failed:", e.message));
});

if (isMain) {
  cron.schedule(config.scanCron, () => {
    runScan().catch((e) => console.error("[cron] Scan failed:", e.message));
  });

  app.listen(config.port, "0.0.0.0", () => {
    console.log(`[server] Listening on :${config.port}`);
    console.log(`[server] Scan scheduled: ${config.scanCron}`);
  });
}

export { app };
