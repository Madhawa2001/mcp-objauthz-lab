# How it is built

| File | Role |
|---|---|
| [`src/store.js`](../src/store.js) | In-memory multi-tenant seed data: 3 tenant orgs (*Acme/Alice*, *Globex/Bob*, *Initech/Carol*, 2 notes each) + 1 admin org (*Platform Ops/Dana*, no notes). |
| [`src/auth.js`](../src/auth.js) | `resolveSession(token)` → server-trusted `{ user, org, role }`; `requireOrgAccess(session, object)` — the object-level check; `requireAdminRole(session)` — the role check. |
| [`src/tools.js`](../src/tools.js) | Eighteen tools plus one resource (`note://{token}/{orgId}/{noteId}`). Thirteen planted-bug handlers (one per scenario, S1-S13). |
| [`src/server.js`](../src/server.js) | Stdio MCP server. Reads `LAB_MODE`/`LAB_S1..S13` env vars, passes a `modes` object to `registerTools`. |
| [`src/http-server.js`](../src/http-server.js) | Per-request Streamable HTTP MCP server (2026-07-28 and stateless legacy requests) with bearer-selected lab roles and a separate unauthenticated reset API. |
| [`src/http-tool-adapter.js`](../src/http-tool-adapter.js) | Adapts the unchanged scenario handlers to the v2 SDK, binds the bearer actor to each call, and forwards request headers for S10/S11. |
| [`src/run-store.js`](../src/run-store.js) | Keeps one seeded in-memory store per run ID, shared by all four actors; clears all runs on reset. |
| [`agentgateway.example.yaml`](../agentgateway.example.yaml) | Local agentgateway routes for MCP (four actor bearer keys) and the unauthenticated reset API. |
| [`poc/exploit.js`](../poc/exploit.js) | MCP client running the 38-row two-way gate: all 13 scenarios in isolation, plus the all-`fixed` hardened build. |
| [`test/`](../test/) | `node --test` suite (92 tests): `auth.js`/`store.js` unit tests with no MCP transport, `docs-consistency` (docs and citation checked against the code), `ci-hardening` (the action's and workflows' supply-chain and privilege rules), `security-hardening` plus `readme-poc-output`, which start the server, and `fixture-annotations` (the per-marker check of the detection fixtures). |

**Identity model (deliberate simplification).** Each tool takes a lab `token`
the server resolves to a fixed user, org, and role. The caller never asserts its
own org or role — only presents a token. In a production MCP server this identity
would come from the transport / OAuth layer; the lab passes it per call so it
stays a single process and the authorization logic is explicit and easy to read.

Over HTTP, the `Authorization: Bearer` header selects the synthetic
Alice/Bob/Carol/Dana **actor** and its server-trusted role. The adapter removes
the `token` tool argument from the HTTP schema and supplies the bearer actor to
the unchanged handlers. The HTTP note resource URI is
`note://{orgId}/{noteId}`; the adapter likewise supplies its actor. All four
actors share the selected `X-Lab-Run-Id` store so one learner can switch roles
within an experiment. The HTTP entry creates an MCP server for each request,
but the run store lives until global reset or process exit. The stdio entry
keeps its original per-call token and single-store behavior.
