import { detectIncidents } from "../src/detector.js";

const makeLogs = (n, overrides = {}) =>
  Array.from({ length: n }, (_, i) => ({
    serviceId: "svc_xxx",
    level: "error",
    message: "AttributeError: 'NoneType' has no 'id' at core/views.py:42",
    timestamp: new Date().toISOString(),
    ...overrides,
  }));

test("returns incident when error count exceeds threshold", () => {
  const logs = makeLogs(15);
  const incidents = detectIncidents(logs, 10);
  expect(incidents).toHaveLength(1);
  expect(incidents[0].count).toBe(15);
});

test("returns empty when count below threshold", () => {
  const logs = makeLogs(5);
  expect(detectIncidents(logs, 10)).toHaveLength(0);
});

test("groups distinct error classes into separate incidents", () => {
  const logsA = makeLogs(12);
  const logsB = makeLogs(12, { message: "ValueError: bad input at core/jobs.py:99" });
  const incidents = detectIncidents([...logsA, ...logsB], 10);
  expect(incidents).toHaveLength(2);
});

test("incident includes fingerprint and source", () => {
  const logs = makeLogs(12);
  const [incident] = detectIncidents(logs, 10);
  expect(incident.fingerprint).toBeTruthy();
  expect(incident.source).toBe("railway_logs");
});
