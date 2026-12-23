// Local S11 experiment: compare the quota-limited tool with ordinary creation.
// Requires the lab backend and agentgateway at their documented local ports.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

const endpoint = "http://127.0.0.1:3100/mcp";
const expectedMode = process.argv[2];
if (expectedMode !== "vuln" && expectedMode !== "fixed") {
  console.error("Usage: npm run experiment:s11 -- <vuln|fixed>");
  process.exit(2);
}
const runId = `quota_${Date.now().toString(36)}_${randomBytes(3).toString("hex")}`;
const firstClient = "1.2.3.4";
const secondClient = "5.6.7.8";
const meta = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "s11-quota-experiment", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

async function callTool(name, args, forwardedFor) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer alice-token",
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": "tools/call",
      "Mcp-Name": name,
      "X-Lab-Run-Id": runId,
      "X-Forwarded-For": forwardedFor,
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args, _meta: meta },
    }),
  });
  const body = await response.text();
  assert.equal(response.status, 200, `${name}: HTTP ${response.status}: ${body}`);
  const data = response.headers.get("content-type")?.includes("text/event-stream")
    ? body.match(/^data: (.+)$/m)?.[1]
    : body;
  assert.ok(data, `${name}: empty MCP response`);
  const payload = JSON.parse(data);
  assert.ok(payload.result, `${name}: ${data}`);
  return {
    isError: !!payload.result.isError,
    value: JSON.parse(payload.result.content[0].text),
  };
}

function show(label, result) {
  console.log(`${label}: ${result.isError ? "DENIED" : "ALLOWED"}`);
}

console.log(`S11 ${expectedMode} run: ${runId} (Alice, local lab)`);
for (let i = 1; i <= 3; i++) {
  const result = await callTool("note_create_limited", { title: `limited-${i}` }, firstClient);
  assert.equal(result.isError, false, `limited call ${i}: ${JSON.stringify(result.value)}`);
  assert.equal(result.value.orgId, "org_acme");
  show(`Limited ${i}, same X-Forwarded-For`, result);
}

const overQuota = await callTool("note_create_limited", { title: "limited-over-quota" }, firstClient);
assert.equal(overQuota.isError, true, "fourth limited call should exceed the quota");
assert.match(overQuota.value.error, /Quota exceeded/);
show("Limited 4, same X-Forwarded-For", overQuota);

const normal = await callTool("note_create", { title: "ordinary-create-control" }, firstClient);
assert.equal(normal.isError, false, `ordinary create: ${JSON.stringify(normal.value)}`);
assert.equal(normal.value.orgId, "org_acme");
show("Ordinary note_create control", normal);

const changed = await callTool("note_create_limited", { title: "limited-changed-header" }, secondClient);
assert.equal(changed.isError, expectedMode === "fixed",
  `S11 ${expectedMode}: changed-header outcome was ${JSON.stringify(changed.value)}`);
if (!changed.isError) assert.equal(changed.value.orgId, "org_acme");
show("Limited 5, changed X-Forwarded-For", changed);

const listed = await callTool("note_list", {}, firstClient);
assert.equal(listed.isError, false);
const titles = new Set(listed.value.map((note) => note.title));
for (const title of ["limited-1", "limited-2", "limited-3", "ordinary-create-control"]) {
  assert.ok(titles.has(title), `missing created note: ${title}`);
}
assert.equal(titles.has("limited-over-quota"), false);
assert.equal(titles.has("limited-changed-header"), expectedMode === "vuln");
console.log(`Verified note_list: ordinary create succeeded; changed-header create ${expectedMode === "vuln" ? "succeeded" : "was denied"}.`);
console.log(`S11 ${expectedMode}: PASS`);
