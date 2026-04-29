import { jest } from "@jest/globals";

// Must set env vars before config.js is imported
process.env.SERVICES = "svc_test";
process.env.REPO_MAP = '{"svc_test":"owner/repo"}';
process.env.SCAN_SECRET = "test-secret";
process.env.DATA_DIR = "./data";

jest.unstable_mockModule("../src/scanner.js", () => ({
  runScan: jest.fn().mockResolvedValue(undefined),
}));
jest.unstable_mockModule("node-cron", () => ({
  default: { schedule: jest.fn() },
}));
jest.unstable_mockModule("../src/dedup.js", () => ({
  createStore: jest.fn().mockResolvedValue({
    listIncidents: jest.fn().mockReturnValue([]),
  }),
}));

const { default: request } = await import("supertest");
const { app } = await import("../src/server.js");

test("GET / returns ok", async () => {
  const res = await request(app).get("/");
  expect(res.status).toBe(200);
  expect(res.body.status).toBe("ok");
});

test("POST /scan requires auth", async () => {
  const res = await request(app).post("/scan");
  expect(res.status).toBe(401);
});

test("POST /scan with valid token triggers scan", async () => {
  const res = await request(app)
    .post("/scan")
    .set("Authorization", "Bearer test-secret");
  expect(res.status).toBe(200);
  expect(res.body.status).toBe("scan started");
});
