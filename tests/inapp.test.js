import { jest } from "@jest/globals";
global.fetch = jest.fn();
beforeEach(() => jest.clearAllMocks());

test("getErrorsForApp returns normalized incidents", async () => {
  fetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      errors: [{
        fingerprint: "fp1", exception_type: "ValueError", message: "bad",
        traceback: "...", file: "core/views.py", line: 42,
        first_seen: "2026-04-28T05:00:00Z", last_seen: "2026-04-28T06:00:00Z",
        count: 15, tenant_slug: "acme", request_path: "/jobs/1/", request_method: "POST",
      }],
    }),
  });
  const { getErrorsForApp } = await import("../src/inapp.js");
  const incidents = await getErrorsForApp("svc_xxx", "https://crm.fastfixhelp.com", "secret", new Date(0), 1);
  expect(incidents).toHaveLength(1);
  expect(incidents[0].source).toBe("inapp");
  expect(incidents[0].fingerprint).toBe("fp1");
  expect(incidents[0].tenantSlug).toBe("acme");
});

test("getErrorsForApp returns [] on 403", async () => {
  fetch.mockResolvedValue({ ok: false, status: 403, json: async () => ({}) });
  const { getErrorsForApp } = await import("../src/inapp.js");
  const incidents = await getErrorsForApp("svc_xxx", "https://crm.fastfixhelp.com", "bad", new Date(), 1);
  expect(incidents).toEqual([]);
});
