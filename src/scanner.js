import { config } from "./config.js";
import { getLogsForService } from "./railway.js";
import { detectIncidents } from "./detector.js";
import { getErrorsForApp } from "./inapp.js";
import { runAgentSession } from "./agent.js";
import { sendAlert } from "./email.js";
import { createStore } from "./dedup.js";
import path from "path";

// Cache the store Promise — prevents duplicate DB init on concurrent cron + POST /scan calls
let _storePromise = null;
let _scanRunning = false;

export async function getStore() {
  if (!_storePromise) {
    _storePromise = createStore(path.join(config.dataDir, "incidents.db"));
  }
  return _storePromise;
}

export async function runScan() {
  if (_scanRunning) {
    console.log("[scanner] Scan already in progress, skipping");
    return;
  }
  _scanRunning = true;
  try {
  console.log("[scanner] Starting scan at", new Date().toISOString());
  const store = await getStore();
  const since = new Date(Date.now() - config.dedupHours * 3600 * 1000);

  for (const serviceId of config.services) {
    const repo = config.repoMap[serviceId];
    if (!repo) {
      console.warn(`[scanner] No repo mapped for ${serviceId}, skipping`);
      continue;
    }

    let incidents = [];

    // In-app errors (preferred — richer data)
    const appBaseUrl = config.appEndpoints[serviceId];
    if (appBaseUrl) {
      const inappIncidents = await getErrorsForApp(
        serviceId, appBaseUrl, config.opsAgentSecret, since, 1
      );
      incidents.push(...inappIncidents.filter((i) => i.count >= config.errorThreshold));
    }

    // Railway log scraping (always run for infra-level errors)
    const logs = await getLogsForService(serviceId, since.toISOString(), new Date().toISOString());
    const logIncidents = detectIncidents(logs, config.errorThreshold);
    incidents.push(...logIncidents);

    // Deduplicate by fingerprint (first occurrence wins — inapp pushed first, so it wins)
    const seen = new Set();
    incidents = incidents.filter((i) => {
      if (seen.has(i.fingerprint)) return false;
      seen.add(i.fingerprint);
      return true;
    });

    for (const incident of incidents) {
      if (store.isKnown(incident.fingerprint, config.dedupHours)) {
        console.log(`[scanner] Skipping known incident ${incident.fingerprint}`);
        continue;
      }

      store.markSeen(incident.fingerprint, { ...incident });
      console.log(`[scanner] New incident: ${incident.exceptionType} in ${repo}`);

      let result;
      try {
        result = await runAgentSession({ ...incident, repo });
      } catch (e) {
        console.error(`[scanner] Agent session failed for ${incident.fingerprint}:`, e.message);
        store.updateStatus(incident.fingerprint, "agent_error");
        continue;
      }

      store.updateStatus(incident.fingerprint, result.status, result.prUrl);

      if (result.prUrl) {
        await sendAlert(
          `[FastFix Ops] ${result.merged ? "Auto-merged" : "PR opened"}: ${incident.exceptionType}`,
          `<p>Incident in <strong>${repo}</strong> (${serviceId})</p>
           <p>Error: ${incident.exceptionType}: ${incident.message}</p>
           <p>PR: <a href="${result.prUrl}">${result.prUrl}</a></p>
           <p>Status: ${result.status}</p>`
        );
      }
    }
  }

  console.log("[scanner] Scan complete");
  } finally {
    _scanRunning = false;
  }
}
