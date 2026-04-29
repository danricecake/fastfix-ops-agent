import { jest } from "@jest/globals";

// Must be set before config.js is imported (via agent.js)
process.env.SERVICES = "svc_test";
process.env.REPO_MAP = '{"svc_test":"owner/repo"}';

jest.unstable_mockModule("@anthropic-ai/sdk", () => ({
  default: class Anthropic {
    get messages() {
      return {
        create: jest.fn().mockResolvedValue({
          stop_reason: "end_turn",
          content: [{ type: "text", text: "No fix needed." }],
        }),
      };
    }
  },
}));

test("runAgentSession returns a result object with prUrl and status", async () => {
  const { runAgentSession } = await import("../src/agent.js");
  const incident = {
    fingerprint: "fp1", source: "inapp", serviceId: "svc_x",
    exceptionType: "ValueError", message: "bad value", traceback: "...",
    file: "core/views.py", line: 42, count: 15,
    tenantSlug: "acme", requestPath: "/jobs/", requestMethod: "POST",
    repo: "Danricecake/fastfix-crm-v2",
  };
  const result = await runAgentSession(incident);
  expect(result).toHaveProperty("prUrl");
  expect(result).toHaveProperty("status");
  expect(result).toHaveProperty("merged");
});
