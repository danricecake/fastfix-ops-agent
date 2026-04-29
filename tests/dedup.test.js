import { createStore } from "../src/dedup.js";

test("isKnown returns false for new fingerprint", async () => {
  const store = await createStore(":memory:");
  expect(store.isKnown("fp1", 24)).toBe(false);
});

test("isKnown returns true after markSeen within dedup window", async () => {
  const store = await createStore(":memory:");
  store.markSeen("fp1", { serviceId: "svc_x", source: "inapp", message: "boom", count: 5 });
  expect(store.isKnown("fp1", 24)).toBe(true);
});

test("isKnown returns false after dedup window expires", async () => {
  const store = await createStore(":memory:");
  store.db.run(
    "INSERT INTO incidents (fingerprint, service_id, source, message, count, status, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ["fp2", "svc_x", "inapp", "boom", 1, "pending",
     new Date(Date.now() - 25 * 3600 * 1000).toISOString(),
     new Date(Date.now() - 25 * 3600 * 1000).toISOString()]
  );
  expect(store.isKnown("fp2", 24)).toBe(false);
});

test("listIncidents returns recent rows", async () => {
  const store = await createStore(":memory:");
  store.markSeen("fp3", { serviceId: "svc_x", source: "inapp", message: "err", count: 2 });
  const rows = store.listIncidents(10);
  expect(rows).toHaveLength(1);
  expect(rows[0].fingerprint).toBe("fp3");
});
