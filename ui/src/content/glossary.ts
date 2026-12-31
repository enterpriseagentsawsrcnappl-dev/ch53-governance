export interface GlossaryTerm {
  term: string;
  definition: string;
  location: string;
}

/** Terms from this project's domain. Each location names the file and symbol where the term is implemented. */
export const GLOSSARY: GlossaryTerm[] = [
  {
    term: 'Append-only log',
    definition: 'A store that accepts new records and reads, but has no update or delete operation. Changes are made by writing a new record.',
    location: 'app/store.py: AuditStore protocol (append, query, chain)',
  },
  {
    term: 'Audit record',
    definition: 'One row of the log: actor, action, resource, outcome, time and a small event object, sealed into the tenant chain.',
    location: 'app/tools.py: AuditLog.record()',
  },
  {
    term: 'Hash chain',
    definition: 'Each record stores the hash of the record before it, so changing, removing or reordering one record breaks every later link.',
    location: 'app/tools.py: seal() and verify_chain()',
  },
  {
    term: 'prev_hash and hash',
    definition: 'prev_hash points to the previous record. hash is SHA-256 over prev_hash and the canonical JSON of the record body.',
    location: 'app/tools.py: seal()',
  },
  {
    term: 'Genesis hash',
    definition: 'The prev_hash of the first record in a tenant chain: 64 zeros.',
    location: 'app/store.py: GENESIS',
  },
  {
    term: 'Keyset pagination',
    definition: 'Paging by a value from the last row shown (here seq), not by an offset. New rows at the head do not shift older pages.',
    location: 'app/tools.py: list_records(); app/store.py: MemoryAuditStore.query and PostgresAuditStore.query',
  },
  {
    term: 'Cursor',
    definition: 'An opaque string the client passes back to get the next page. It is base64url JSON holding the seq; malformed cursors return 422.',
    location: 'app/tools.py: _encode_cursor() and _decode_cursor()',
  },
  {
    term: 'Idempotency key (event_id)',
    definition: 'A caller-supplied id. Retrying a write with the same id and the same content returns the stored record; different content returns 409.',
    location: 'app/tools.py: AuditLog.record(); app/store.py: PostgresAuditStore.append',
  },
  {
    term: 'Content digest',
    definition: 'SHA-256 over the record fields before sealing. It is what the idempotency check compares.',
    location: 'app/tools.py: _content_digest()',
  },
  {
    term: 'Governed action',
    definition: 'An action wrapped so that exactly one audit record is written for it, with outcome success, failure or denied.',
    location: 'app/agent.py: governed()',
  },
  {
    term: 'Denied outcome',
    definition: 'The outcome recorded when a policy refuses an action. The wrapped work is skipped and the refusal is still recorded.',
    location: 'app/tools.py: OUTCOMES; app/agent.py: governed() docstring',
  },
  {
    term: 'Masking',
    definition: 'Replacing email, card-like and phone-like text with placeholders before the record is stored and hashed.',
    location: 'app/tools.py: mask_text(), mask_value(), check_event()',
  },
  {
    term: 'Secret-named key',
    definition: 'An event key such as password, token or api_key. Such events are refused with 422 secret_in_event, not stored.',
    location: 'app/tools.py: SECRET_KEY and _reject_secret_keys()',
  },
  {
    term: 'Role capability',
    definition: 'What a role may do: writer writes, auditor reads and verifies, compliance also exports. Unknown or missing roles get nothing (deny by default).',
    location: 'app/tools.py: ROLE_CAPABILITIES and authorize()',
  },
  {
    term: 'Tenant scope',
    definition: 'The tenant every call acts on. It comes from the X-Tenant-Id header set by the gateway, never from the body.',
    location: 'app/main.py: get_tenant()',
  },
  {
    term: 'Write-once export',
    definition: 'A stored CSV that cannot be overwritten. The sink refuses a second put to the same key.',
    location: 'app/store.py: ExportSink.put_once(), MemoryExportSink, S3ExportSink',
  },
  {
    term: 'S3 Object Lock (COMPLIANCE)',
    definition: 'An S3 setting that stops an object being deleted or overwritten until its retain-until date. Used for exports in AWS only.',
    location: 'app/store.py: S3ExportSink.put_once()',
  },
  {
    term: 'Export row limit',
    definition: 'The maximum number of rows an export may return. Above it the request fails with 413 and no partial file is produced.',
    location: 'app/tools.py: export_rows(); app/config.py: max_export_rows',
  },
  {
    term: 'CSV formula guard',
    definition: 'A cell that starts with =, +, -, @ or a tab is prefixed with a single quote so a spreadsheet shows it as text.',
    location: 'app/tools.py: _csv_cell()',
  },
  {
    term: 'Advisory lock',
    definition: 'A PostgreSQL transaction lock keyed by tenant. It makes commit order match sequence order for one tenant.',
    location: 'app/store.py: PostgresAuditStore.append() (pg_advisory_xact_lock)',
  },
  {
    term: 'Tail truncation',
    definition: 'Deleting the newest records. The chain alone cannot detect it, so the head hash must be anchored elsewhere, for example in an exported sha256.',
    location: 'app/tools.py: verify_chain() docstring',
  },
];
