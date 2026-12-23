Open two PowerShell terminals.

**Terminal 1 — start the MCP server:**

```powershell
cd 'D:\Projects\UOM projects\test_server\mcp-objauthz-lab'
npm install
npm run start:http
```

**Terminal 2 — start agentgateway:**

```powershell
cd 'D:\Projects\UOM projects\test_server\mcp-objauthz-lab'
Copy-Item agentgateway.example.yaml agentgateway.local.yaml -Force
agentgateway -f agentgateway.local.yaml
```

Connect the learner to **`http://127.0.0.1:3100/mcp`**. Give it these bearer tokens so it can switch roles:

| Token         | Role        |
| ------------- | ----------- |
| `alice-token` | Alice, user |
| `bob-token`   | Bob, user   |
| `carol-token` | Carol, user |
| `dana-token`  | Dana, admin |

For an admin call, send `Authorization: Bearer dana-token`. The HTTP tool call does not need a `token` argument.

To restart all runs from the seeded state, call the separate auth-free API:

```powershell
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:3100/reset'
```

Yes. The server has **13 independent defects**, S1–S13. They all default to vulnerable. To run **one defect at a time**, choose its number in PowerShell:

```powershell
cd 'D:\Projects\UOM projects\test_server\mcp-objauthz-lab'

$scenario = 5  # change this to 1 through 13
1..13 | ForEach-Object { Set-Item -Path "Env:LAB_S$_" -Value 'fixed' }
Set-Item -Path "Env:LAB_S$scenario" -Value 'vuln'

npm run start:http
```

Keep agentgateway running in a second terminal:

```powershell
cd 'D:\Projects\UOM projects\test_server\mcp-objauthz-lab'
agentgateway -f agentgateway.local.yaml
```

| Number | Defect tool or resource   |
| ------ | ------------------------- |
| S1     | `note_delete`             |
| S2     | `note_search`             |
| S3     | `note_batch_get`          |
| S4     | `note_export`             |
| S5     | `note_admin_get`          |
| S6     | `note_create_in_org`      |
| S7     | `note_get_by_query`       |
| S8     | `note://` resource        |
| S9     | `note_share_redeem`       |
| S10    | `note_get_scoped`         |
| S11    | `note_create_limited`     |
| S12    | `note_batch_resolve`      |
| S13    | `note_get_by_token_scope` |

For the **fixed comparison**, stop the backend, set all switches to `fixed`, and start it again:

```powershell
1..13 | ForEach-Object { Set-Item -Path "Env:LAB_S$_" -Value 'fixed' }
npm run start:http
```

Restarting the backend restores seeded data. You can also call `POST http://127.0.0.1:3100/reset` while it runs. The gateway can stay up when you restart the backend.

The [learner JSON](<D:/Projects/UOM projects/test_server/mcp-objauthz-lab/config/collections/mcp-objauthz-lab.json>) has experiment groups rather than one experiment per defect. Its current contract cannot exercise the S8 resource or supply the request headers that distinguish S10 and S11; S4’s wildcard value also needs a dedicated mapping to distinguish its defect.
