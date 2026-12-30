# MCP and agent invocations

`app/mcp_server.py` exposes four FastMCP tools over stdio. They call the same functions in `app/tools.py` as
the REST routes. The tenant and role come from the host's environment, not from the tool arguments, so the
model cannot choose its own scope.

```mermaid
sequenceDiagram
  participant H as MCP host
  participant M as app/mcp_server.py
  participant T as app/tools.py
  H->>M: start with GOVERNANCE_MCP_TENANT_ID and GOVERNANCE_MCP_ROLE
  H->>M: call audit.record(actor_id, action, resource_type, outcome, event)
  M->>T: authorize writer, then AuditLog.record
  T-->>M: sealed record
  M-->>H: result
  H->>M: call audit.verify()
  M->>T: authorize auditor, then verify_chain
  T-->>M: ok, records_checked, head_hash
  M-->>H: result
```

| Tool | Role | Effect |
|---|---|---|
| `audit.record` | writer | Appends one record. Secrets are refused, personal data is masked. |
| `audit.list` | auditor, compliance | Newest-first page with keyset cursor. |
| `audit.verify` | auditor, compliance | Checks the hash chain. |
| `audit.export_csv` | compliance | Returns the filtered CSV and its row count. |

There is no MCP tool that updates or deletes a record.
