# Request flow

## Write one record

A platform component writes a governed action's outcome. The write is sealed into the tenant's chain
under a per-tenant lock, so commit order equals sequence order.

```mermaid
sequenceDiagram
  participant C as Component
  participant API as app/main.py
  participant L as AuditLog app/tools.py
  participant S as AuditStore app/store.py
  C->>API: POST /v1/audit/records with X-Tenant-Id and X-Role writer
  API->>API: authorize records:write, deny by default
  API->>L: record(actor, action, outcome, event, event_id)
  L->>L: reject secret keys, mask email, card and phone, check size
  L->>S: append(tenant, event_id, digest, build)
  S->>S: lock tenant, return existing if event_id seen, else seal with prev_hash
  S-->>L: record, created
  L-->>API: sealed record
  API-->>C: 201 RecordOut
```

If the store is unavailable the write is retried with bounded backoff. The retry is safe because the
event_id is idempotent. After the last attempt the caller gets 503 and the action is not reported as
successful.

## List with keyset pagination

```mermaid
sequenceDiagram
  participant A as Auditor
  participant API as app/main.py
  participant L as list_records
  participant S as AuditStore
  A->>API: GET /v1/audit/records?limit=50&cursor=...
  API->>L: list_records(filters, limit, cursor)
  L->>L: clamp limit to 1..200, decode cursor to seq
  L->>S: query(filters, before_seq, limit+1), newest first
  S-->>L: up to limit+1 rows
  L->>L: trim to limit, encode next cursor if an extra row exists
  L-->>API: items and next_cursor
  API-->>A: PageOut
```

## Export under write-once retention

```mermaid
sequenceDiagram
  participant O as Compliance officer
  participant API as app/main.py
  participant L as store_export
  participant K as ExportSink
  O->>API: POST /v1/audit/exports
  API->>L: store_export(filters)
  L->>L: export_rows with the same query as the list, refuse above max rows
  L->>K: put_once(key, csv bytes, retain_until)
  K-->>L: stored, or ExportExists then 409
  L->>L: record audit.export.store with row count and sha256
  L-->>O: 201 ExportOut
```
