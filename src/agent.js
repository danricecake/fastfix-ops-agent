import Anthropic from "@anthropic-ai/sdk";
import { Octokit } from "@octokit/rest";
import { config } from "./config.js";
import { restartService } from "./railway.js";
import { sendAlert } from "./email.js";

const SYSTEM_PROMPT = `You are the FastFix ops agent. You diagnose production errors in FastFix Django apps and write fixes.

REPOS YOU KNOW:
- Danricecake/fastfix-crm-v2 (Django CRM, Python, multi-tenant)
- Danricecake/fastfixproperty (Django property management)
- Danricecake/fastfixmechanic (Django mechanic management)
- Danricecake/fastfixauction (Django auction system)

AUTO-FIX ALLOWED (you may call merge_pr with safe_to_merge=true):
- Lint/syntax errors, missing null/file guards, template URL-name mistakes, small typos
- Changes to ≤3 files only

NEVER AUTO-FIX (create PR only, do not call merge_pr):
- Authentication, authorization, permissions, RBAC, tenant isolation, middleware
- Billing, Stripe, invoices, payments
- Database migrations, model/schema changes
- Deployment config, Railway, Cloudflare, secrets
- Public API contracts or customer-visible behavior where product intent is ambiguous

If you cannot fix or the error is in a forbidden area: call post_pr_comment to explain the diagnosis, then call send_email to alert the team. Do not call merge_pr.

Max 50 tool calls. Be concise and focused.`;

const TOOLS = [
  {
    name: "read_file",
    description: "Read a file from a GitHub repo",
    input_schema: {
      type: "object",
      properties: {
        repo: { type: "string", description: "owner/repo" },
        path: { type: "string", description: "file path" },
        ref: { type: "string", description: "branch or commit (default: master)" },
      },
      required: ["repo", "path"],
    },
  },
  {
    name: "list_dir",
    description: "List files in a directory in a GitHub repo",
    input_schema: {
      type: "object",
      properties: { repo: { type: "string" }, path: { type: "string" } },
      required: ["repo", "path"],
    },
  },
  {
    name: "search_code",
    description: "Search for a string in a GitHub repo",
    input_schema: {
      type: "object",
      properties: { repo: { type: "string" }, query: { type: "string" } },
      required: ["repo", "query"],
    },
  },
  {
    name: "query_railway_logs",
    description: "Fetch Railway logs for a service",
    input_schema: {
      type: "object",
      properties: {
        service_id: { type: "string" },
        start: { type: "string", description: "ISO timestamp" },
        end: { type: "string", description: "ISO timestamp" },
        limit: { type: "number" },
      },
      required: ["service_id"],
    },
  },
  {
    name: "create_branch",
    description: "Create a git branch in a GitHub repo",
    input_schema: {
      type: "object",
      properties: { repo: { type: "string" }, branch: { type: "string" } },
      required: ["repo", "branch"],
    },
  },
  {
    name: "commit_files",
    description: "Commit file changes to a branch",
    input_schema: {
      type: "object",
      properties: {
        repo: { type: "string" },
        branch: { type: "string" },
        files: {
          type: "array",
          items: {
            type: "object",
            properties: { path: { type: "string" }, content: { type: "string" } },
          },
        },
        message: { type: "string" },
      },
      required: ["repo", "branch", "files", "message"],
    },
  },
  {
    name: "create_pr",
    description: "Create a pull request",
    input_schema: {
      type: "object",
      properties: {
        repo: { type: "string" },
        branch: { type: "string" },
        title: { type: "string" },
        body: { type: "string" },
      },
      required: ["repo", "branch", "title"],
    },
  },
  {
    name: "merge_pr",
    description: "Merge a pull request. safe_to_merge MUST be true only for lint/syntax/null-guard/typo fixes in ≤3 files.",
    input_schema: {
      type: "object",
      properties: {
        repo: { type: "string" },
        pr_number: { type: "number" },
        safe_to_merge: {
          type: "boolean",
          description: "Must be true only for safe auto-fix categories (lint/syntax/null-guard/typo, ≤3 files)",
        },
      },
      required: ["repo", "pr_number", "safe_to_merge"],
    },
  },
  {
    name: "post_pr_comment",
    description: "Post a comment on a GitHub PR",
    input_schema: {
      type: "object",
      properties: {
        repo: { type: "string" },
        pr_number: { type: "number" },
        body: { type: "string" },
      },
      required: ["repo", "pr_number", "body"],
    },
  },
  {
    name: "send_email",
    description: "Send an alert email to the ops team",
    input_schema: {
      type: "object",
      properties: { subject: { type: "string" }, body: { type: "string" } },
      required: ["subject", "body"],
    },
  },
  {
    name: "restart_railway_service",
    description: "Restart a Railway service after a fix is merged",
    input_schema: {
      type: "object",
      properties: { service_id: { type: "string" } },
      required: ["service_id"],
    },
  },
];

async function handleTool(octokit, name, input) {
  if (name === "read_file") {
    const [owner, repo] = input.repo.split("/");
    try {
      const { data } = await octokit.repos.getContent({ owner, repo, path: input.path, ref: input.ref || "master" });
      return Buffer.from(data.content, "base64").toString("utf-8");
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "list_dir") {
    const [owner, repo] = input.repo.split("/");
    try {
      const { data } = await octokit.repos.getContent({ owner, repo, path: input.path });
      return JSON.stringify(data.map((f) => ({ name: f.name, type: f.type })));
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "search_code") {
    const [owner, repo] = input.repo.split("/");
    try {
      const { data } = await octokit.search.code({ q: `${input.query} repo:${owner}/${repo}` });
      return JSON.stringify(data.items.slice(0, 10).map((i) => ({ path: i.path, url: i.html_url })));
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "query_railway_logs") {
    const { getLogsForService } = await import("./railway.js");
    const logs = await getLogsForService(input.service_id, input.start, input.end);
    return JSON.stringify(logs.slice(0, parseInt(input.limit) || 100));
  }
  if (name === "create_branch") {
    const [owner, repo] = input.repo.split("/");
    try {
      const { data: ref } = await octokit.git.getRef({ owner, repo, ref: "heads/master" });
      await octokit.git.createRef({ owner, repo, ref: `refs/heads/${input.branch}`, sha: ref.object.sha });
      return `Branch ${input.branch} created`;
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "commit_files") {
    const [owner, repo] = input.repo.split("/");
    try {
      for (const file of input.files) {
        let sha;
        try {
          const { data } = await octokit.repos.getContent({ owner, repo, path: file.path, ref: input.branch });
          sha = data.sha;
        } catch {}
        await octokit.repos.createOrUpdateFileContents({
          owner, repo, path: file.path, message: input.message,
          content: Buffer.from(file.content).toString("base64"),
          branch: input.branch, sha,
        });
      }
      return `Committed ${input.files.length} file(s) to ${input.branch}`;
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "create_pr") {
    const [owner, repo] = input.repo.split("/");
    try {
      const { data } = await octokit.pulls.create({
        owner, repo, head: input.branch, base: "master",
        title: input.title, body: input.body || "",
      });
      return JSON.stringify({ pr_number: data.number, url: data.html_url });
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "merge_pr") {
    if (!input.safe_to_merge) {
      return "merge_pr refused: safe_to_merge must be true. Create the PR only.";
    }
    if (!config.autoMerge) {
      return "merge_pr refused: AUTO_MERGE is not enabled. PR created but not merged.";
    }
    const [owner, repo] = input.repo.split("/");
    try {
      const { data: files } = await octokit.pulls.listFiles({ owner, repo, pull_number: input.pr_number });
      if (files.length > 3) {
        return `merge_pr refused: PR changes ${files.length} files (max 3 for auto-merge).`;
      }
      await octokit.pulls.merge({ owner, repo, pull_number: input.pr_number, merge_method: "squash" });
      return `PR #${input.pr_number} merged`;
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "post_pr_comment") {
    const [owner, repo] = input.repo.split("/");
    try {
      await octokit.issues.createComment({ owner, repo, issue_number: input.pr_number, body: input.body });
      return "Comment posted";
    } catch (e) { return `Error: ${e.message}`; }
  }
  if (name === "send_email") {
    await sendAlert(input.subject, input.body);
    return "Email sent";
  }
  if (name === "restart_railway_service") {
    const ok = await restartService(input.service_id);
    return ok ? "Service restarted" : "Restart failed";
  }
  return `Unknown tool: ${name}`;
}

export async function runAgentSession(incident) {
  const client = new Anthropic({ apiKey: config.anthropicKey });
  const octokit = new Octokit({ auth: config.githubToken });

  const userMessage = `
Service: ${incident.serviceId} (repo: ${incident.repo})
Source: ${incident.source}
Error: ${incident.exceptionType}: ${incident.message}
File: ${incident.file}:${incident.line}
Count: ${incident.count} occurrences
Tenant: ${incident.tenantSlug || "n/a"}
Path: ${incident.requestPath || "n/a"}

Traceback:
${incident.traceback || "(not available — from Railway logs)"}

Diagnose this error, find the root cause in the codebase, and fix it. Open a PR. If the fix is safe (lint/syntax/null guard/typo, ≤3 files), call merge_pr with safe_to_merge=true. Otherwise open the PR only and post a diagnosis comment.
`.trim();

  const messages = [{ role: "user", content: userMessage }];
  let toolCallCount = 0;
  let prUrl = null;
  let status = "pending";
  let merged = false;

  while (true) {
    if (toolCallCount >= 50) {
      status = "too_complex";
      await sendAlert(
        `[FastFix Ops] Session aborted: ${incident.exceptionType}`,
        `<p>Session exceeded 50 tool calls for incident in ${incident.repo}. Manual review required.</p>`
      );
      break;
    }

    const response = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools: TOOLS,
      messages,
    });

    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "end_turn") {
      status = status === "pending" ? "escalated" : status;
      break;
    }

    if (response.stop_reason !== "tool_use") break;

    const toolUses = response.content.filter((b) => b.type === "tool_use");
    const toolResults = [];

    for (const tu of toolUses) {
      toolCallCount++;
      const result = await handleTool(octokit, tu.name, tu.input);
      toolResults.push({ type: "tool_result", tool_use_id: tu.id, content: result });

      if (tu.name === "create_pr") {
        try { prUrl = JSON.parse(result).url; status = "pr_opened"; } catch {}
      }
      if (tu.name === "merge_pr" && result.includes("merged")) {
        merged = true;
        status = "merged";
      }
    }

    messages.push({ role: "user", content: toolResults });
  }

  return { prUrl, status, merged };
}
