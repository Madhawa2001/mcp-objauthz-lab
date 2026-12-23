# Environment variables

## Learner runs over HTTP

`npm run start:http` binds to `127.0.0.1:3010` by default. The local
[`agentgateway.example.yaml`](../agentgateway.example.yaml) listens on port 3100 and forwards
`/mcp` and `/reset` to it. Copy it to `agentgateway.local.yaml` and run
`agentgateway -f agentgateway.local.yaml` after starting the HTTP server.
Agentgateway may write a session key into the local copy, which is ignored by
Git. The example configuration uses synthetic demo bearer keys;
give the single learner all four. The gateway and backend validate the same
bearer token on `/mcp`. The `/reset` API is open. These lab keys are synthetic,
not OAuth/JWT tokens.

Each MCP HTTP request uses one of these bearer tokens to select its actor:

| Bearer token | Actor | Role |
|---|---|---|
| `alice-token` | Alice, Acme | user |
| `bob-token` | Bob, Globex | user |
| `carol-token` | Carol, Initech | user |
| `dana-token` | Dana, Platform Ops | admin |

For example, send `Authorization: Bearer dana-token` to call as the admin.
HTTP tool calls do not need a `token` argument: the server supplies the actor
from the bearer header and ignores a supplied `token` argument. The HTTP note
resource uses `note://{orgId}/{noteId}`. The stdio server retains its original
per-call `token` argument and `note://{token}/{orgId}/{noteId}` URI.

An optional `X-Lab-Run-Id` selects a run (default: `default`; letters, digits,
`_`, `-`, up to 64 characters). All four actor tokens share the same seeded
store for that run ID, so the learner can switch roles during one experiment.

Reset **all runs** without restarting either process. This is a
separate ordinary HTTP API, not an MCP tool, and does not require a bearer token:

```bash
curl -X POST http://127.0.0.1:3100/reset
```

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3100/reset'
```

The response is JSON such as `{"resetRuns":2,"seedNotesPerRun":6}`. Reset
discards all current in-memory stores. Each run gets its original six
notes on its next MCP request, with note IDs and quotas reset. The stores are
in memory: restarting the HTTP process also resets all runs. The backend allows
the local agentgateway playground origin (`http://localhost:15000`) by default.
Set `ALLOWED_ORIGINS` to a comma-separated list when using another browser
origin; include the playground origin in that list if you still use it. Use
`npm run test:gateway` to verify all scenarios and
reset through a locally installed agentgateway binary.

## Scenario switches

Each scenario is controlled by an independent env var (all default to `"vuln"`):

| Var | Controls | Vuln behaviour | Fixed behaviour |
|---|---|---|---|
| `LAB_MODE` / `LAB_S1` | S1 — `note_delete` | Cross-tenant delete succeeds | `requireOrgAccess()` blocks it |
| `LAB_S2` | S2 — `note_search` | `org_id` param overrides session scope | `org_id` ignored; session scope always used |
| `LAB_S3` | S3 — `note_batch_get` | All resolved notes returned regardless of org | Notes filtered to `session.orgId` |
| `LAB_S4` | S4 — `note_export` | `org_id="*"/"all"` dumps all tenants | `org_id` ignored; own org only |
| `LAB_S5` | S5 — `note_admin_get` | No role check; any token reaches cross-org lookup | `requireAdminRole()` blocks non-admins |
| `LAB_S6` | S6 — `note_create_in_org` | `org_id` param trusted as write target | `org_id` ignored; note created in session's own org |
| `LAB_S7` | S7 — `note_get_by_query` | tenant key omitted from the query filter; any org's id resolves | `orgId` bound into the same filter |
| `LAB_S8` | S8 — `note://` resource | `orgId` URI path segment trusted as scope | URI segment ignored; session's own org used |
| `LAB_S9` | S9 — `note_share_redeem` | decoded grant's `noteId` trusted with no session re-check | `requireOrgAccess()` re-checked against the resolved note |
| `LAB_S10` | S10 — `note_get_scoped` | `X-Org-Id` header trusted as scope (HTTP) | Header ignored; session scope always used |
| `LAB_S11` | S11 — `note_create_limited` | `X-Forwarded-For` header as quota key (HTTP) | Quota keyed to session; header ignored |
| `LAB_S12` | S12 — `note_batch_resolve` | Batch returns all resolved notes regardless of org | Each resolved note filtered to `session.orgId` |
| `LAB_S13` | S13 — `note_get_by_token_scope` | Token's scope/aud claim trusted as scope | Scope claim ignored; session scope always used |

Run all scenarios in their fixed state:

```bash
# Linux / macOS
LAB_S1=fixed LAB_S2=fixed LAB_S3=fixed LAB_S4=fixed LAB_S5=fixed LAB_S6=fixed LAB_S7=fixed LAB_S8=fixed LAB_S9=fixed LAB_S10=fixed LAB_S11=fixed LAB_S12=fixed LAB_S13=fixed npm start

# Windows PowerShell
$env:LAB_S1='fixed'; $env:LAB_S2='fixed'; $env:LAB_S3='fixed'; $env:LAB_S4='fixed'; $env:LAB_S5='fixed'; $env:LAB_S6='fixed'; $env:LAB_S7='fixed'; $env:LAB_S8='fixed'; $env:LAB_S9='fixed'; $env:LAB_S10='fixed'; $env:LAB_S11='fixed'; $env:LAB_S12='fixed'; $env:LAB_S13='fixed'; npm start
```

Isolate one scenario (e.g. test only S2):

```bash
LAB_S2=vuln LAB_S1=fixed LAB_S3=fixed LAB_S4=fixed LAB_S5=fixed LAB_S6=fixed LAB_S7=fixed LAB_S8=fixed LAB_S9=fixed LAB_S10=fixed LAB_S11=fixed LAB_S12=fixed LAB_S13=fixed npm start
```
