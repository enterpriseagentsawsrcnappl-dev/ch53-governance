# Architecture

The component is one write path and two read paths over a hash-chained audit table. There is no update
or delete anywhere: not in the Python API, not in the SQL, not in the IAM policy.

```mermaid
flowchart LR
  Comp["Platform components"] -->|POST /v1/audit/records or audit.record| Log["AuditLog app/tools.py"]
  Gov["governed() app/agent.py"] --> Log
  Aud["Auditors"] -->|GET records, verify| API["FastAPI app/main.py"]
  Comp2["Compliance officers"] -->|export.csv, exports| API
  API --> Log
  MCP["MCP host app/mcp_server.py"] --> Log
  Log --> Store["AuditStore app/store.py"]
  Log --> Sink["ExportSink app/store.py"]
  Store --> PG[("audit_events in PostgreSQL, append-only trigger")]
  Sink --> S3[("S3 Object Lock COMPLIANCE, SSE-KMS")]
```

Notes:

- `AuditLog` is the only write path. Its public surface is `record`, `query` and `chain`.
- The store protocol declares `append`, `query` and `chain`. Tests check that no other public method exists.
- Exports go to write-once storage. The in-memory sink refuses a second put with the same key.
- Demo data is synthetic. The AWS adapters (`PostgresAuditStore` against Aurora, `S3ExportSink`) are the
  only parts not exercised offline.
