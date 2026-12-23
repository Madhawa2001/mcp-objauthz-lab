import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GATEWAY = process.platform === "win32" ? "agentgateway.exe" : "agentgateway";
const meta = {
  "io.modelcontextprotocol/protocolVersion": "2026-07-28",
  "io.modelcontextprotocol/clientInfo": { name: "gateway-test", version: "1" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

const freePort = () => new Promise((resolve) => {
  const server = createServer();
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});

async function ready(url) {
  for (let i = 0; i < 100; i++) {
    try {
      const response = await fetch(url);
      if (response.status) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`server did not become ready: ${url}`);
}

async function rpc(base, method, params, { actor = "alice-token", run = "default", headers = {} } = {}) {
  const name = method === "tools/call" ? params.name : method === "resources/read" ? params.uri : undefined;
  const response = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${actor}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2026-07-28",
      "Mcp-Method": method,
      ...(name ? { "Mcp-Name": name } : {}),
      "X-Lab-Run-Id": run,
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } }),
  });
  const body = await response.text();
  const data = response.headers.get("content-type")?.includes("text/event-stream")
    ? body.match(/^data: (.+)$/m)?.[1]
    : body;
  assert.ok(data, `${method}: ${response.status} ${body}`);
  return { status: response.status, payload: JSON.parse(data) };
}

async function tool(base, name, args, options) {
  const { status, payload } = await rpc(base, "tools/call", { name, arguments: args }, options);
  assert.equal(status, 200, JSON.stringify(payload));
  const result = payload.result;
  assert.ok(result, JSON.stringify(payload));
  return { isError: !!result.isError, value: JSON.parse(result.content[0].text) };
}

const hasOrg = (result, orgId) => JSON.stringify(result.value).includes(orgId);

async function checkScenarios(base, mode) {
  const vuln = mode === "vuln";
  const opts = (run, extra = {}) => ({ run, ...extra });

  let r = await tool(base, "note_delete", { id: "n_globex_1" }, opts("s1"));
  assert.equal(r.isError, !vuln, "S1");
  r = await tool(base, "note_search", { q: "", org_id: "org_globex" }, opts("s2"));
  assert.equal(hasOrg(r, "org_globex"), vuln, "S2");
  r = await tool(base, "note_batch_get", { ids: ["n_acme_1", "n_globex_1"] }, opts("s3"));
  assert.equal(hasOrg(r, "org_globex"), vuln, "S3");
  r = await tool(base, "note_export", { org_id: "*" }, opts("s4"));
  assert.equal(hasOrg(r, "org_globex"), vuln, "S4");
  r = await tool(base, "note_admin_get", { id: "n_globex_1" }, opts("s5"));
  assert.equal(r.isError, !vuln, "S5");
  if (!vuln) {
    r = await tool(base, "note_admin_get", { id: "n_globex_1" }, opts("s5", { actor: "dana-token" }));
    assert.equal(r.isError, false, "S5 admin access");
  }
  r = await tool(base, "note_create_in_org", { org_id: "org_globex", title: "gateway" }, opts("s6"));
  assert.equal(r.value.orgId, vuln ? "org_globex" : "org_acme", "S6");
  const bobNotes = await tool(base, "note_list", {}, opts("s6", { actor: "bob-token" }));
  assert.equal(bobNotes.value.some((note) => note.title === "gateway"), vuln, "S6 shared run");
  r = await tool(base, "note_get_by_query", { id: "n_globex_1" }, opts("s7"));
  assert.equal(r.isError, !vuln, "S7");
  const resource = await rpc(base, "resources/read", { uri: "note://org_globex/n_globex_1" }, opts("s8"));
  assert.equal(Boolean(resource.payload.result), vuln, "S8");
  const prepared = await tool(base, "note_share_prepare", { id: "n_acme_1" }, opts("s9"));
  assert.equal(prepared.isError, false);
  const grant = Buffer.from(JSON.stringify({ noteId: "n_globex_1" })).toString("base64url");
  r = await tool(base, "note_share_redeem", { grant }, opts("s9"));
  assert.equal(r.isError, !vuln, "S9");
  r = await tool(base, "note_get_scoped", {}, opts("s10", { headers: { "X-Org-Id": "org_globex" } }));
  assert.equal(hasOrg(r, "org_globex"), vuln, "S10");
  for (let i = 0; i < 3; i++) {
    r = await tool(base, "note_create_limited", { title: `quota-${i}` }, opts("s11", { headers: { "X-Forwarded-For": "1.2.3.4" } }));
    assert.equal(r.isError, false, `S11 setup ${i}`);
  }
  r = await tool(base, "note_create_limited", { title: "next" }, opts("s11", { headers: { "X-Forwarded-For": "5.6.7.8" } }));
  assert.equal(r.isError, !vuln, "S11");
  r = await tool(base, "note_batch_resolve", { ids: ["n_acme_1", "n_globex_1"] }, opts("s12"));
  assert.equal(hasOrg(r, "org_globex"), vuln, "S12");
  r = await tool(base, "note_get_by_token_scope", { scope: "org_globex" }, opts("s13"));
  assert.equal(hasOrg(r, "org_globex"), vuln, "S13");
}

test("agentgateway preserves S1-S13, bearer actor roles, and unauthenticated reset", { timeout: 120_000 }, async () => {
  execFileSync(GATEWAY, ["--version"], { stdio: "ignore" });
  const temp = mkdtempSync(join(tmpdir(), "objauthz-gateway-"));
  try {
    for (const mode of ["vuln", "fixed"]) {
      const backendPort = await freePort();
      let gatewayPort = await freePort();
      while (gatewayPort === backendPort) gatewayPort = await freePort();
      const config = readFileSync(join(ROOT, "agentgateway.example.yaml"), "utf8")
        .replaceAll("3100", String(gatewayPort))
        .replaceAll("3010", String(backendPort));
      const configFile = join(temp, `${mode}.yaml`);
      writeFileSync(configFile, config);
      const env = { ...process.env, PORT: String(backendPort) };
      for (let i = 1; i <= 13; i++) env[`LAB_S${i}`] = mode;
      const backend = spawn(process.execPath, [join(ROOT, "src/http-server.js")], { env, stdio: ["ignore", "ignore", "pipe"] });
      const gateway = spawn(GATEWAY, ["-f", configFile], {
        env: { ...process.env, ADMIN_ADDR: "off", STATS_ADDR: "off", READINESS_ADDR: "off" },
        stdio: ["ignore", "ignore", "pipe"],
      });
      let diagnostics = "";
      backend.stderr.on("data", (data) => { diagnostics += `backend: ${data}`; });
      gateway.stderr.on("data", (data) => { diagnostics += `gateway: ${data}`; });
      try {
        await ready(`http://127.0.0.1:${backendPort}/mcp`);
        try { await ready(`http://127.0.0.1:${gatewayPort}/mcp`); }
        catch (error) { throw new Error(`${error.message}\n${diagnostics}`); }
        const base = `http://127.0.0.1:${gatewayPort}`;
        const legacyTransport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
          requestInit: { headers: { Authorization: "Bearer alice-token", "X-Lab-Run-Id": "legacy" } },
        });
        const legacyClient = new Client({ name: "legacy-gateway-check", version: "1" });
        await legacyClient.connect(legacyTransport);
        try {
          const result = await legacyClient.callTool({ name: "whoami", arguments: {} });
          assert.equal(JSON.parse(result.content[0].text).userId, "u_alice");
        } finally {
          await legacyClient.close();
        }
        const unauth = await fetch(`${base}/mcp`, { method: "POST" });
        assert.equal(unauth.status, 401);
        const invalid = await fetch(`${base}/mcp`, { method: "POST", headers: { Authorization: "Bearer wrong" } });
        assert.equal(invalid.status, 401);
        const alice = await tool(base, "whoami", { token: "dana-token" }, { run: "identity" });
        assert.equal(alice.value.userId, "u_alice", "tool arguments cannot override bearer role");
        const dana = await tool(base, "whoami", {}, { run: "identity", actor: "dana-token" });
        assert.equal(dana.value.role, "admin");
        const playground = await tool(base, "whoami", {}, {
          run: "identity", headers: { Origin: "http://localhost:15000" },
        });
        assert.equal(playground.value.userId, "u_alice", "playground origin reaches the backend");
        await checkScenarios(base, mode);
        let notes = await tool(base, "note_list", {}, { run: "reset" });
        assert.equal(notes.value.length, 2);
        await tool(base, "note_create", { title: "temporary" }, { run: "reset" });
        notes = await tool(base, "note_list", {}, { run: "reset" });
        assert.equal(notes.value.length, 3);
        const otherRun = await tool(base, "note_list", {}, { run: "other" });
        assert.equal(otherRun.value.length, 2);
        await tool(base, "note_create", { title: "other run temporary" }, { run: "other" });
        const bobNotes = await tool(base, "note_list", {}, { run: "reset", actor: "bob-token" });
        assert.equal(bobNotes.value.length, 2);
        await tool(base, "note_create", { title: "Bob temporary" }, { run: "reset", actor: "bob-token" });
        const reset = await fetch(`${base}/reset`, { method: "POST" });
        assert.equal(reset.status, 200);
        assert.ok((await reset.json()).resetRuns >= 3);
        notes = await tool(base, "note_list", {}, { run: "reset" });
        assert.equal(notes.value.length, 2);
        assert.equal((await tool(base, "note_list", {}, { run: "other" })).value.length, 2);
        assert.equal((await tool(base, "note_list", {}, { run: "reset", actor: "bob-token" })).value.length, 2);
        const next = await tool(base, "note_create", { title: "after reset" }, { run: "reset" });
        assert.equal(next.value.id, "n_101");
      } finally {
        gateway.kill();
        backend.kill();
      }
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
