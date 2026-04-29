import crypto from "crypto";

function parseLog(log) {
  const excMatch = log.message.match(/^(\w+(?:\.\w+)*Error|\w+Exception|Error): .+ at (.+):(\d+)/);
  if (excMatch) {
    return { exceptionType: excMatch[1], file: excMatch[2], line: parseInt(excMatch[3]) };
  }
  return { exceptionType: "Unknown", file: "", line: 0 };
}

function fingerprint(serviceId, { exceptionType, file, line }) {
  const src = `${serviceId}:${exceptionType}:${file}:${line}`;
  return crypto.createHash("sha256").update(src).digest("hex").slice(0, 32);
}

export function detectIncidents(logs, threshold = 10) {
  const errorLogs = logs.filter((l) => l.level === "error" || l.level === "ERROR");
  const groups = new Map();

  for (const log of errorLogs) {
    const parsed = parseLog(log);
    const fp = fingerprint(log.serviceId, parsed);
    if (!groups.has(fp)) {
      groups.set(fp, {
        fingerprint: fp,
        source: "railway_logs",
        serviceId: log.serviceId,
        ...parsed,
        message: log.message,
        traceback: "",
        count: 0,
        firstSeen: log.timestamp,
        lastSeen: log.timestamp,
        tenantSlug: null,
        requestPath: null,
      });
    }
    const g = groups.get(fp);
    g.count++;
    g.lastSeen = log.timestamp;
  }

  return [...groups.values()].filter((g) => g.count >= threshold);
}
