import { jest } from "@jest/globals";

global.fetch = jest.fn();
beforeEach(() => jest.clearAllMocks());

test("getLogsForService returns normalized log array", async () => {
  fetch.mockResolvedValue({
    json: async () => ({
      data: {
        logs: {
          edges: [
            { node: { timestamp: "2026-04-28T06:00:00Z", message: "ERROR: boom", level: "error" } },
          ],
        },
      },
    }),
  });
  const { getLogsForService } = await import("../src/railway.js");
  const logs = await getLogsForService("svc_xxx", "2026-04-28T05:00:00Z", "2026-04-28T06:00:00Z");
  expect(logs).toHaveLength(1);
  expect(logs[0].level).toBe("error");
  expect(logs[0].serviceId).toBe("svc_xxx");
});

test("getLogsForService returns [] on GraphQL errors", async () => {
  fetch.mockResolvedValue({ json: async () => ({ errors: [{ message: "bad" }] }) });
  const { getLogsForService } = await import("../src/railway.js");
  const logs = await getLogsForService("svc_xxx");
  expect(logs).toEqual([]);
});

test("restartService calls mutation and returns true", async () => {
  fetch.mockResolvedValue({ json: async () => ({ data: { serviceInstanceRestart: true } }) });
  const { restartService } = await import("../src/railway.js");
  const result = await restartService("svc_xxx");
  expect(result).toBe(true);
});
