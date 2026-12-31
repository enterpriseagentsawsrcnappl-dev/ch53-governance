// Excerpts are copied from the real files. Long calls are cut after a line break; the code is not changed.

export interface FileExplainer {
  file: string;
  purpose: string;
  excerpt: string;
  note: string;
}

export const CODE_LAYOUT: FileExplainer[] = [
  {
    file: 'app/store.py',
    purpose: 'Storage adapters. The AuditStore protocol has only append, query and chain. MemoryAuditStore serves tests and the offline demo; PostgresAuditStore is used by compose.',
    excerpt: `class AuditStore(Protocol):
    """Append and read only. There is deliberately no update or delete method."""

    def append(self, tenant_id: str, event_id: str, digest: str, build: BuildFn) -> tuple[dict[str, Any], bool]: ...
    def query(self, tenant_id: str, filters: AuditFilters, before_seq: int | None, limit: int) -> list[dict[str, Any]]: ...
    def chain(self, tenant_id: str) -> list[dict[str, Any]]: ...`,
    note: 'The protocol is the first guarantee: a caller cannot reach an update path it cannot name. test_store_protocol_declares_only_append_query_and_chain checks this.',
  },
  {
    file: 'app/tools.py',
    purpose: 'The single write path (AuditLog.record), masking, sealing, keyset paging, export and chain verification. Every side effect of the audit log happens here.',
    excerpt: `def seal(prev_hash: str, body: dict[str, Any]) -> dict[str, Any]:
    digest_input = prev_hash + "|" + _canonical(body)
    return {**body, "prev_hash": prev_hash, "hash": hashlib.sha256(digest_input.encode("utf-8")).hexdigest()}`,
    note: 'seal() links each record to the one before it. verify_chain() recomputes this hash for every record.',
  },
  {
    file: 'app/tools.py (write retry)',
    purpose: 'AuditLog.record retries transient store failures with doubling delays, and turns an unrecorded write into 503.',
    excerpt: `        for attempt in range(1, self._attempts + 1):
            try:
                record, _created = self._store.append(tenant_id, event_id, digest, build)
                return record
            except IdempotencyConflict as exc:
                raise AuditError(409, "idempotency_conflict",
                                 "event_id was already used for a different record") from exc
            except AuditStoreUnavailable:
                if attempt < self._attempts:
                    self._sleep(self._retry_delay * (2 ** (attempt - 1)))
        raise AuditError(503, "audit_unavailable",
                         "audit record could not be written; the action is not reported as successful")`,
    note: 'Failures are never success. After the last attempt the caller gets 503 and the action is not reported as recorded.',
  },
  {
    file: 'app/tools.py (paging)',
    purpose: 'list_records turns a cursor into a seq bound and fetches one extra row to learn whether another page exists.',
    excerpt: `    limit = max(1, min(limit, 200))
    before = _decode_cursor(cursor) if cursor else None
    rows = log.query(tenant_id, filters, before, limit + 1)
    page = rows[:limit]
    next_cursor = _encode_cursor(page[-1]["seq"]) if len(rows) > limit else None`,
    note: 'Because the bound is seq, a record appended while a client pages arrives at the head and cannot shift an older page.',
  },
  {
    file: 'app/store.py (PostgresAuditStore.append)',
    purpose: 'The PostgreSQL write. A transaction advisory lock per tenant serialises writes, so the next seq and prev_hash are read and written together.',
    excerpt: `            with self._lock, self._conn.transaction():
                self._conn.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (tenant_id,))
                found = self._conn.execute(
                    "SELECT digest, data FROM audit_events WHERE tenant_id = %s AND event_id = %s",
                    (tenant_id, event_id),
                ).fetchone()`,
    note: 'The event_id lookup is the idempotency check. A matching digest returns the stored record; a different digest raises IdempotencyConflict.',
  },
  {
    file: 'app/main.py',
    purpose: 'The FastAPI app. Each route checks the role, calls a function in tools.py, and returns a Pydantic model. Errors use the {"code","message"} envelope.',
    excerpt: `@app.post("/v1/audit/records", response_model=RecordOut, status_code=201, tags=["audit records"],
          summary="Write one audit record (platform components, role writer)", responses=ERRORS)
def write_record(body: RecordIn, tenant: str = Depends(get_tenant), role: str | None = Depends(get_role),
                 log: AuditLog = Depends(get_log)) -> RecordOut:
    authorize(role, "records:write")
    record = log.record(tenant_id=tenant, actor_id=body.actor_id, action=body.action,`,
    note: 'Tenant and role are read from headers (get_tenant, get_role). The body never sets them. There is no PUT, PATCH or DELETE route.',
  },
  {
    file: 'app/agent.py',
    purpose: 'governed(), a context manager that gives one governed action exactly one record, with outcome success, failure or denied.',
    excerpt: `    try:
        yield state
    except Exception as exc:
        log.record(outcome="failure", event={"error": type(exc).__name__}, **common)
        raise
    state["record"] = log.record(outcome=state["outcome"], event=state["event"], **common)`,
    note: 'The failure branch records only the exception type, not its message, and then re-raises. This project has no model call, so no LangGraph graph is used.',
  },
  {
    file: 'app/mcp_server.py',
    purpose: 'The MCP server (FastMCP). It takes tenant and role from the host environment and calls the same tools.py functions as the REST routes.',
    excerpt: `@mcp.tool(name="audit.list")
def audit_list(actor_id: str | None = None, action: str | None = None, resource_type: str | None = None,
               outcome: str | None = None, limit: int = 50, cursor: str | None = None) -> dict[str, Any]:
    """List audit records newest first with keyset pagination (roles auditor, compliance)."""
    log, _, tenant, role = _context()
    authorize(role, "records:read")`,
    note: 'Tool arguments never include a tenant or a role, so model output cannot widen the scope.',
  },
  {
    file: 'app/config.py',
    purpose: 'Runtime settings from GOVERNANCE_* environment variables. Empty database and bucket settings select the offline adapters.',
    excerpt: `class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="GOVERNANCE_", extra="ignore")

    database_url: str | None = None           # None: in-memory audit store (tests, local demo)
    export_bucket: str | None = None          # None: in-memory export sink; set for S3 Object Lock`,
    note: 'Compose sets GOVERNANCE_DATABASE_URL, so the API uses PostgreSQL there. Unit tests do not set it.',
  },
  {
    file: 'app/seed.py',
    purpose: 'Synthetic demo records loaded at startup when GOVERNANCE_SEED_DEMO is true. Event ids are fixed, so a restart writes nothing new.',
    excerpt: `def seed(log: AuditLog, tenant_id: str = DEMO_TENANT) -> int:
    """Write the demo records. Returns the number of records passed in (idempotent on event_id)."""
    for index, item in enumerate(DEMO_EVENTS, start=1):
        log.record(tenant_id=tenant_id, actor_id=item["actor_id"], action=item["action"],`,
    note: 'All identifiers, the email and the card-like number in the demo are obviously fake. Masking replaces the email and card with placeholders before storage.',
  },
  {
    file: 'ui/src/api/client.ts',
    purpose: 'The console fetch wrapper. It sends the X-Tenant-Id and X-Role headers the API requires and turns error bodies into ApiError.',
    excerpt: `export function sessionHeaders(session: Session): Record<string, string> {
  return { 'X-Tenant-Id': session.tenant, 'X-Role': session.role };
}`,
    note: 'The UI has no edit or delete control. Its only write-like action is the CSV download, which is a GET.',
  },
  {
    file: 'ui/src/components/AuditRecordsPanel.tsx',
    purpose: 'The records table on the overview. It keeps a stack of cursors for Previous and Next, and downloads the CSV with the same filters.',
    excerpt: `  function nextPage() {
    if (records.data?.next_cursor) setCursors((stack) => [...stack, records.data!.next_cursor]);
  }

  function previousPage() {
    setCursors((stack) => (stack.length > 1 ? stack.slice(0, -1) : stack));
  }`,
    note: 'The stack holds the cursor that starts each page shown, so Previous returns to an exact earlier page.',
  },
];

export interface RequestStep {
  step: string;
  detail: string;
}

export const REQUEST_FLOWS: { name: string; steps: RequestStep[] }[] = [
  {
    name: 'Write a record (POST /v1/audit/records)',
    steps: [
      { step: 'Headers', detail: 'get_tenant reads X-Tenant-Id (401 if missing); get_role reads X-Role.' },
      { step: 'Authorise', detail: 'authorize(role, "records:write"). Unknown or missing roles get 403.' },
      { step: 'Check', detail: 'check_event refuses secret-named keys (422), masks text and enforces the 4096-byte limit.' },
      { step: 'Seal', detail: 'AuditLog.record builds the body and seals it with the previous hash (seal).' },
      { step: 'Append', detail: 'store.append writes under the tenant lock; a retry on store failure, then 503 if it still fails.' },
      { step: 'Respond', detail: '201 with the RecordOut model, including seq, prev_hash and hash.' },
    ],
  },
  {
    name: 'Read a page (GET /v1/audit/records)',
    steps: [
      { step: 'Authorise', detail: 'authorize(role, "records:read"): auditor or compliance.' },
      { step: 'Filter', detail: 'make_filters builds AuditFilters from the query string; times are made UTC.' },
      { step: 'Page', detail: 'list_records decodes the cursor, asks for limit + 1 rows, and returns next_cursor when a row is left over.' },
      { step: 'Respond', detail: 'PageOut with items and next_cursor (null on the last page).' },
    ],
  },
  {
    name: 'Download the CSV (GET /v1/audit/export.csv)',
    steps: [
      { step: 'Authorise', detail: 'authorize(role, "export:download"): compliance only.' },
      { step: 'Collect', detail: 'export_rows uses the same query as the list, in batches of 500, and raises 413 above the row limit.' },
      { step: 'Format', detail: 'export_csv_text writes the header and one line per record, guarding formula cells.' },
      { step: 'Record', detail: 'log.record writes audit.export.download, so the download is itself in the log.' },
      { step: 'Respond', detail: 'text/csv with Content-Disposition attachment; filename="audit-export.csv".' },
    ],
  },
];

export const TEST_MAP: { file: string; covers: string }[] = [
  { file: 'tests/unit/test_append_only.py', covers: 'No update or delete in the public surface, the store protocol, the app code, the schema trigger, the role grants and the IAM file.' },
  { file: 'tests/unit/test_pagination.py', covers: 'Newest-first order, no duplicates or gaps while records arrive, filters, cursor validation and tenant isolation.' },
  { file: 'tests/unit/test_export_and_verify.py', covers: 'CSV content and the formula guard, row count equal to the list count, the 413 limit, write-once export and chain verification.' },
  { file: 'tests/unit/test_agent.py', covers: 'governed(): one record per action, denied and failed outcomes, and an unrecordable success being raised.' },
  { file: 'tests/unit/test_record.py', covers: 'Sealing from genesis, masking, secret keys, size limits, idempotency, retries and the 503 path.' },
  { file: 'tests/unit/test_api.py', covers: 'Status codes, roles, the error envelope, validation, the OpenAPI document and Swagger.' },
  { file: 'tests/unit/test_mcp.py', covers: 'The four MCP tools, their names, the bound log and the missing-tenant refusal.' },
];
