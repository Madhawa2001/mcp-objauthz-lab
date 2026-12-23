#!/usr/bin/env node
// Streamable HTTP lab entry: bearer-selected actors, shared seeded runs, and
// a separate global reset API. Scenario handlers remain in tools.js.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { AuthnError, resolveSession } from "./auth.js";
import { createStore } from "./store.js";
import { createRunRegistry } from "./run-store.js";
import { createHttpToolAdapter } from "./http-tool-adapter.js";
import { registerTools } from "./tools.js";

const fixed = (value) => value === "fixed" || value === "1" || value === "true";
const modes = Object.fromEntries(Array.from({ length: 13 }, (_, index) => {
  const scenario = index + 1;
  const value = process.env[`LAB_S${scenario}`] ?? (scenario === 1 ? process.env.LAB_MODE : undefined);
  return [`s${scenario}`, fixed(value) ? "fixed" : "vuln"];
}));
const HERE = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(join(HERE, "..", "package.json"), "utf8"));
const runs = createRunRegistry();
const identityStore = createStore();

function authenticate(req) {
  const header = req.headers.authorization;
  const match = typeof header === "string" && /^Bearer ([^\s]+)$/i.exec(header);
  if (!match) throw new AuthnError("missing bearer token");
  return { actorToken: match[1], ...resolveSession(identityStore, match[1]) };
}

function runIdFrom(req) {
  const value = req.headers["x-lab-run-id"] ?? "default";
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw new TypeError("invalid X-Lab-Run-Id");
  }
  return value;
}

const handler = createMcpHandler(({ requestInfo }) => {
  const headers = Object.fromEntries(requestInfo.headers);
  const principal = authenticate({ headers });
  const run = runs.get(runIdFrom({ headers }));
  const server = new McpServer({ name: "mcp-objauthz-lab", version });
  registerTools(createHttpToolAdapter(server, requestInfo.headers, principal), run.store, modes);
  return server;
});
const handleMcp = toNodeHandler(handler, { onerror: (error) => console.error(error) });

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? 3010);
// The local agentgateway playground runs on localhost:15000. Additional origins
// can be supplied explicitly for other browser clients.
const allowedOrigins = new Set((process.env.ALLOWED_ORIGINS ?? "http://localhost:15000")
  .split(",").map((origin) => origin.trim()).filter(Boolean));

const httpServer = createServer(async (req, res) => {
  // Validate browser Origins before the MCP handler or reset operation runs.
  const origin = req.headers.origin;
  let requestHost;
  try { requestHost = new URL(`http://${req.headers.host}`).hostname; } catch {}
  if (!new Set(["127.0.0.1", "localhost", "[::1]", host]).has(requestHost)
      || (origin && origin !== `http://${req.headers.host}` && !allowedOrigins.has(origin))) {
    res.writeHead(403).end("invalid origin");
    return;
  }
  try {
    if (req.url === "/reset") {
      if (req.method !== "POST") {
        res.writeHead(405, { Allow: "POST" }).end("method not allowed");
        return;
      }
      const resetRuns = runs.resetAll();
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify({ resetRuns, seedNotesPerRun: 6 }));
      return;
    }
    if (req.url !== "/mcp") {
      res.writeHead(404).end("not found");
      return;
    }
    authenticate(req);
    runIdFrom(req);
    await handleMcp(req, res);
  } catch (error) {
    if (error instanceof AuthnError) {
      res.writeHead(401, { "WWW-Authenticate": "Bearer", "Cache-Control": "no-store" }).end("unauthorized");
    } else if (error instanceof TypeError) {
      res.writeHead(400).end(error.message);
    } else {
      console.error(error);
      res.writeHead(500).end("internal error");
    }
  }
});

httpServer.listen(port, host, () => {
  console.error(`[mcp-objauthz-lab:http] up on ${host}:${port}  S10=${modes.s10}  S11=${modes.s11}`);
});
