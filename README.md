# ch53: Append-Only Audit Log and Export

**Book chapter 53: Risk Management, Compliance and Auditability.** A platform component that records every
governed action in a hash-chained audit log with no update or delete path. Auditors page through the log
with keyset pagination, verify that the chain is complete and unaltered, and export filtered CSV that is
stored under write-once retention.

PRD: [PRD-CH53-GOVERNANCE](../../../PRDs/PRD-CH53-GOVERNANCE.md)

All data is synthetic. Identifiers, emails and card numbers in the demo are obviously fake.

## Architecture and flow diagrams

Full diagrams with descriptions are in `docs/`: [architecture](docs/architecture.md),
[request flow](docs/request-flow.md), [governed-action flow](docs/agentic-flow.md),
[MCP invocations](docs/mcp-agent-invocations.md).

```mermaid
flowchart LR
  Comp["Platform components"] --> Log["AuditLog app/tools.py"]
  Gov["governed() app/agent.py"] --> Log
  API["FastAPI app/main.py"] --> Log
  MCP["MCP server app/mcp_server.py"] --> Log
  Log --> Store["AuditStore app/store.py"]
  Log --> Sink["ExportSink app/store.py"]
  Store --> PG[("audit_events, trigger refuses UPDATE, DELETE, TRUNCATE")]
  Sink --> S3[("S3 Object Lock COMPLIANCE")]
```

```mermaid
sequenceDiagram
  participant C as Component
  participant API as app/main.py
  participant L as AuditLog
  participant S as AuditStore
  C->>API: POST /v1/audit/records (X-Tenant-Id, X-Role: writer)
  API->>L: record(actor, action, outcome, event, event_id)
  L->>S: append, sealed with prev_hash under a tenant lock
  S-->>API: 201 with seq and hash
```

```mermaid
stateDiagram-v2
  [*] --> Run : governed enter
  Run --> Denied : policy refuses
  Run --> Failed : exception
  Run --> Ok : completes
  Denied --> Recorded : outcome denied
  Failed --> Recorded : outcome failure, re-raise
  Ok --> Recorded : outcome success
  Recorded --> [*]
```

## Run it

Unit tests need no Docker, network or AWS credentials:

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e ".[test]"
pytest -q tests/unit --cov=app --cov-report=term
```

Local stack (API on port 19053, PostgreSQL with pgvector on 25053, React console on 18053):

```bash
docker compose up --build
open http://localhost:18053    # console
open http://localhost:19053/docs    # Swagger UI
```

Swagger UI is at `/docs`, the OpenAPI document at `/openapi.json`.

Every call needs two headers, set by the gateway and never by the client body:

- `X-Tenant-Id`: the tenant (required, else 401)
- `X-Role`: `writer`, `auditor` or `compliance` (anything else, or missing, is 403)

## UI

The console is a Vite, React 18 and TypeScript app in `ui/`, built on the same shell as ch30. It runs on port 18053 and
proxies `/v1`, `/health`, `/openapi.json` and `/docs` to the API (`API_PROXY_TARGET`, `http://api:8000` in compose,
`http://localhost:19053` for `npm run dev`).

```bash
cd ui
npm ci
npm test          # 32 offline vitest tests, no backend needed
npm run build     # typecheck and production build
npm run dev       # http://localhost:18053, needs the API on 19053
```

The left menu, in order:

- **Overview**: four status cards (API liveness, audit store, export storage, hash chain), an animated SVG flow of a
  governed action, and the audit record list. The list pages with keyset paging (10 per page, Previous and Next)
  and filters for actor, action and outcome. **Export CSV** downloads the same filtered rows as CSV. It needs the
  compliance role and is disabled for auditor.
- **API reference**: every operation in the live `/openapi.json` with its tags, request model, response model and status
  codes. The **Open Swagger UI** button links to `/docs`.
- **Knowledge Base**: **Term glossary** (21 terms, each with its location in the code), **About this Project**
  (purpose, implemented items, the README's "Not exercised" list, PRD acceptance statuses), and **Tools & Frameworks**
  (each tool with its version and role). Its tab bar also holds **Code explainer**, with the layout file by file, the
  request flows and the test map.
- **Check My Understanding** (pinned to the bottom): 10 multiple-choice questions, four options each, with explanations.

The console has no edit or delete control. The API has no such routes. The role selector in the top bar sets the
`X-Role` header (auditor or compliance). The tenant is fixed to `tenant-demo`.

## Endpoints

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/health/live` | none | Liveness |
| GET | `/health/ready` | none | Readiness and which adapters are active |
| POST | `/v1/audit/records` | writer | Append one record. `event_id` is an idempotency key. |
| GET | `/v1/audit/records` | auditor, compliance | Newest first. Filters: actor, action, resource type, outcome, time range. `limit` 1 to 200, `cursor`. |
| GET | `/v1/audit/verify` | auditor, compliance | Check the tenant's hash chain. |
| GET | `/v1/audit/export.csv` | compliance | Download the filtered CSV. The download is recorded. |
| POST | `/v1/audit/exports` | compliance | Store the filtered CSV under write-once retention. Returns row count and sha256. |

There is no PUT, PATCH or DELETE route. A test asserts this from the published OpenAPI document.

Errors use `{"code", "message"}`. Codes include `unauthenticated` (401), `forbidden` (403),
`validation_error` and `secret_in_event` (422), `invalid_cursor` (422), `export_too_large` (413),
`idempotency_conflict` and `export_exists` (409), and `audit_unavailable` (503).

## MCP tools

`python -m app.mcp_server` serves stdio MCP. The host sets `GOVERNANCE_MCP_TENANT_ID` and `GOVERNANCE_MCP_ROLE`
for each process. Tools never take a tenant or role argument.

| Tool | Role | Purpose |
|---|---|---|
| `audit.record` | writer | Append one record |
| `audit.list` | auditor, compliance | Page through records |
| `audit.verify` | auditor, compliance | Verify the chain |
| `audit.export_csv` | compliance | Filtered CSV and row count |

## How the guarantees are enforced

- **No update or delete path.** The Python store protocol has `append`, `query` and `chain` only. A test checks
  the public surface of `AuditLog`, both store classes and the protocol. A test scans `app/` for UPDATE or DELETE
  statements on the audit table. The PostgreSQL schema adds a trigger that raises on UPDATE, DELETE and TRUNCATE.
  The `ROLE_GRANTS_SQL` constant gives the application role SELECT and INSERT only. The IAM policy in
  `infra/iam/audit-writer-policy.json` allows no delete or update action and denies object deletion and retention
  bypass.
- **Hash chain.** Each record stores `prev_hash` and `hash` (SHA-256 over canonical JSON). `verify` reports the first
  altered record, sequence gap, reordering or broken link.
- **Exactly one record per governed action.** `governed()` in `app/agent.py` gives each action a fresh event id.
- **Failures are never success.** A write is retried with bounded backoff. A write that still fails raises 503.
- **Pagination is keyset on `seq`.** New records are appended at the head, so they never shift an older page.
- **Export equals the list.** Export and list use the same query. Row counts match for the same filters.
- **Masking and secrets.** Emails, card-like numbers and phone numbers are masked before storage and hashing.
  Keys named like secrets, such as `password` or `api_key`, are refused.

## Tests

- 91 unit tests in `tests/unit/`, all passing.
- 32 UI tests in `ui/src` (vitest, jsdom, mocked fetch, no backend): glossary and quiz content rules, the OpenAPI listing built from a copy of the real `/openapi.json`, routing for every menu item, and the overview's paging, export headers and absence of edit or delete controls.
- Line coverage of `app/` is 85% overall. Excluding the two adapters that need AWS or PostgreSQL
  (`PostgresAuditStore` and `S3ExportSink`), coverage is 97%.

Test files map to the PRD acceptance criteria:

| PRD acceptance criterion | Test file |
|---|---|
| No update or delete path in the code or the IAM policy | `test_append_only.py` |
| Pagination has no duplicates or gaps while records are added | `test_pagination.py` |
| An export's row count equals the filtered list count | `test_export_and_verify.py` |
| Each governed action produces exactly one record | `test_agent.py` |
| Record actor, action, resource, outcome and time (functional requirement 1) | `test_record.py` |
| Export CSV, write-once storage, verification (requirements 4 and 5) | `test_export_and_verify.py` |
| API contract, Swagger, roles, error envelope | `test_api.py` |
| MCP tool list and calls | `test_mcp.py` |

## Not exercised

- `PostgresAuditStore` under load or with concurrent writers. The compose stack runs it against a live database and seeds demo records; the schema and trigger SQL are checked as strings in unit tests only.
- `S3ExportSink` (Object Lock and KMS). Only the in-memory sink is tested.
- Load, failover and multi-instance runs of the compose stack. The stack is checked only by a health request, the UI smoke checks and the screenshots.
- IAM policy in a real AWS account. The file is checked for its allow and deny sets only.
- DynamoDB as the audit table. The PRD lists it as an option. This project uses PostgreSQL 16 in compose; Aurora PostgreSQL, the PRD's other option, is not deployed.
- Concurrent writers across processes. The advisory lock is in the PostgreSQL path, which is not exercised.
- Reconnect after a dropped database connection. The adapter does not reconnect; a restart is needed.
- Tail truncation. Deleting the last record cannot be detected from the chain alone. Anchor the head hash
  (for example in an exported sha256) to detect it.
- Legal retention schedules, regulatory formats beyond CSV, anomaly monitoring, and production readiness, all out of
  scope per the PRD.

## Deviations from the conventions

- No `app/llm.py` and no LangGraph. This component calls no model and has no approval loop. `agent.py` holds the
  governed-action wrapper instead.
- AWS only, no Azure, as the batch rules require.

## Check My Understanding

1. **Why is there no update or delete method on `AuditLog`, and how would a test catch one being added?**
   The public surface is limited to `record`, `query` and `chain`. `test_audit_log_public_surface_has_no_update_or_delete`
   compares the set of public methods exactly, so an added method breaks the test.

2. **A component retries a write after a timeout. How does the audit log avoid a duplicate record?**
   The caller's `event_id` is an idempotency key. The store returns the existing record when the id is known with the
   same content digest. It raises a 409 conflict when the same id arrives with different content.

3. **Why does pagination use `seq` and not the timestamp as the cursor?**
   `seq` is unique and increases with each commit for a tenant. Records written during paging arrive at the head, so
   older pages do not shift. Timestamps can tie, and clock skew can reorder them.

4. **What does `verify` report if someone edits the `outcome` of record 5 directly in the database?**
   It reports `ok: false`, `first_error.seq: 5` and the reason `record content altered`. Recomputing the hash of record 5
   no longer matches the stored `hash`.

5. **What does a denied action look like in the log, and what happens to the work it refused?**
   The body sets `state["outcome"] = "denied"` and skips the work. The log gets one `denied` record with the
   reason in `event`. Nothing else happens.

6. **Why is the export row count guaranteed to match the list count?**
   Both use `log.query` with the same filters, and export pages through all matching rows up to `max_export_rows`.
   Above that limit the request fails with 413, so a partial export is never produced.

7. **Why does an audit write failure raise an error instead of returning a warning?**
   An action that is not recorded cannot be shown to an auditor. Reporting it as successful would hide a gap, so
   `governed()` raises 503 and the caller treats the action as not completed.

8. **Why does the MCP server read the tenant and role from the environment, not from tool arguments?**
   Tool arguments are chosen by the model. Scope set by the host cannot be changed by the model's output.

## Screenshots

The screenshots were taken from the running docker compose stack (API, PostgreSQL and UI) with Chrome headless at 1400 x 1000.

| Page | Screenshot |
|---|---|
| Overview: status cards, flow, audit records | ![Overview](docs/screenshots/overview.png) |
| API reference: every operation from `/openapi.json` | ![API reference](docs/screenshots/api-reference.png) |
| Knowledge Base: term glossary | ![Term glossary](docs/screenshots/knowledge-glossary.png) |
| Knowledge Base: About this Project | ![About this Project](docs/screenshots/knowledge-about.png) |
| Knowledge Base: code explainer tab | ![Code explainer](docs/screenshots/knowledge-code.png) |
| Check My Understanding | ![Check My Understanding](docs/screenshots/check-my-understanding.png) |
| Swagger UI (`/docs`) | ![Swagger UI](docs/screenshots/swagger.png) |

**Compose verification (31 Dec 2026):** `docker compose up --build --wait` started postgres, api and ui, all reporting healthy.
`GET http://localhost:19053/health/live` returned HTTP 200 and `/health/ready` reported `"store":"postgres"`. The console at
`http://localhost:18053/` returned HTTP 200, and its proxied `/v1/audit/records` and `/openapi.json` also returned HTTP 200.
The original build pass ran before the UI was added; this check ran afterwards.
