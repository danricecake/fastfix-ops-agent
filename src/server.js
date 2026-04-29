import express from "express";
import cron from "node-cron";
import { fileURLToPath } from "url";
import { config } from "./config.js";
import { runScan } from "./scanner.js";
import { createStore } from "./dedup.js";
import path from "path";

const isMain = process.argv[1] === fileURLToPath(import.meta.url);

const app = express();

app.get("/", (req, res) => {
  res.json({ status: "ok", next_scan: config.scanCron });
});

app.get("/incidents", async (req, res) => {
  try {
    const store = await createStore(path.join(config.dataDir, "incidents.db"));
    const rows = store.listIncidents(50);
    const html = `<html><body>
      <h2>FastFix Ops Incidents</h2>
      <table border="1" cellpadding="6">
        <tr><th>Fingerprint</th><th>Service</th><th>Source</th><th>Message</th><th>Count</th><th>Status</th><th>PR</th><th>Last Seen</th></tr>
        ${rows.map((r) => `<tr>
          <td>${r.fingerprint}</td><td>${r.service_id}</td><td>${r.source}</td>
          <td>${(r.message || "").slice(0, 80)}</td><td>${r.count}</td><td>${r.status}</td>
          <td>${r.pr_url ? `<a href="${r.pr_url}">PR</a>` : "-"}</td>
          <td>${r.last_seen}</td>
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
