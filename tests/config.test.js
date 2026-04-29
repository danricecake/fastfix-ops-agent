import { jest } from "@jest/globals";

test("exits if SERVICES is missing", async () => {
  const origServices = process.env.SERVICES;
  const origRepoMap = process.env.REPO_MAP;
  delete process.env.SERVICES;
  delete process.env.REPO_MAP;
  const mockExit = jest.spyOn(process, "exit").mockImplementation(() => { throw new Error("process.exit called"); });
  await expect(import("../src/config.js?v=" + Date.now())).rejects.toThrow();
  mockExit.mockRestore();
  process.env.SERVICES = origServices || "";
  if (origRepoMap) process.env.REPO_MAP = origRepoMap;
});
