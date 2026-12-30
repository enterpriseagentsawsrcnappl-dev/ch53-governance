"""Storage adapters for the audit log and for exports.

The audit store is append-only by design: the `AuditStore` protocol has `append`, `query` and
`chain` and nothing that updates or deletes. The PostgreSQL schema adds a trigger that rejects
UPDATE, DELETE and TRUNCATE, and `ROLE_GRANTS_SQL` gives the writer role only SELECT and INSERT.

Adapters:
- MemoryAuditStore / MemoryExportSink: tests and the offline demo (no network, no AWS).
- PostgresAuditStore: the compose stack and an Aurora PostgreSQL deployment (not exercised in unit tests).
- S3ExportSink: S3 with Object Lock in COMPLIANCE mode and KMS encryption (AWS only, not exercised).
"""

from __future__ import annotations

import json
import threading
from datetime import datetime
from typing import Any, Callable, Protocol

GENESIS = "0" * 64  # prev_hash of the first record in each tenant's chain


class AuditStoreUnavailable(Exception):
    """The backing store could not be reached or timed out. The write did not happen."""


class IdempotencyConflict(Exception):
    """The event_id was already used for a record with different content."""


class ExportExists(Exception):
    """A write-once export key already exists."""


class AuditFilters:
    """Equality and time-range filters. Times are timezone-aware UTC datetimes."""

    __slots__ = ("actor_id", "action", "resource_type", "outcome", "occurred_from", "occurred_to")

    def __init__(self, actor_id=None, action=None, resource_type=None, outcome=None,
                 occurred_from: datetime | None = None, occurred_to: datetime | None = None) -> None:
        self.actor_id = actor_id
        self.action = action
        self.resource_type = resource_type
        self.outcome = outcome
        self.occurred_from = occurred_from
        self.occurred_to = occurred_to


# build(prev_hash, seq) returns the sealed record. The store calls it under its own write lock.
BuildFn = Callable[[str, int], dict[str, Any]]


class AuditStore(Protocol):
    """Append and read only. There is deliberately no update or delete method."""

    def append(self, tenant_id: str, event_id: str, digest: str, build: BuildFn) -> tuple[dict[str, Any], bool]: ...
    def query(self, tenant_id: str, filters: AuditFilters, before_seq: int | None, limit: int) -> list[dict[str, Any]]: ...
    def chain(self, tenant_id: str) -> list[dict[str, Any]]: ...


def _matches(record: dict[str, Any], f: AuditFilters) -> bool:
    for name in ("actor_id", "action", "resource_type", "outcome"):
        wanted = getattr(f, name)
        if wanted is not None and record.get(name) != wanted:
            return False
    occurred = datetime.fromisoformat(record["occurred_at"])
    if f.occurred_from is not None and occurred < f.occurred_from:
        return False
    if f.occurred_to is not None and occurred >= f.occurred_to:
        return False
    return True


class MemoryAuditStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._rows: dict[str, list[dict[str, Any]]] = {}
        self._by_event: dict[tuple[str, str], tuple[str, dict[str, Any]]] = {}

    def append(self, tenant_id, event_id, digest, build):
        with self._lock:
            known = self._by_event.get((tenant_id, event_id))
            if known is not None:
                stored_digest, record = known
                if stored_digest != digest:
                    raise IdempotencyConflict(event_id)
                return dict(record), False
            rows = self._rows.setdefault(tenant_id, [])
            prev_hash = rows[-1]["hash"] if rows else GENESIS
            record = build(prev_hash, len(rows) + 1)
            rows.append(record)
            self._by_event[(tenant_id, event_id)] = (digest, record)
            return dict(record), True

    def query(self, tenant_id, filters, before_seq, limit):
        with self._lock:
            out: list[dict[str, Any]] = []
            for record in reversed(self._rows.get(tenant_id, [])):
                if before_seq is not None and record["seq"] >= before_seq:
                    continue
                if not _matches(record, filters):
                    continue
                out.append(dict(record))
                if len(out) >= limit:
                    break
            return out

    def chain(self, tenant_id):
        with self._lock:
            return [dict(r) for r in self._rows.get(tenant_id, [])]


SCHEMA_SQL = [
    """CREATE TABLE IF NOT EXISTS audit_events (
        tenant_id text NOT NULL,
        seq bigint NOT NULL,
        event_id text NOT NULL,
        digest text NOT NULL,
        occurred_at timestamptz NOT NULL,
        actor_id text,
        action text NOT NULL,
        resource_type text NOT NULL,
        outcome text NOT NULL,
        data jsonb NOT NULL,
        PRIMARY KEY (tenant_id, seq),
        UNIQUE (tenant_id, event_id))""",
    """CREATE OR REPLACE FUNCTION audit_events_reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'audit_events is append-only: UPDATE, DELETE and TRUNCATE are refused';
        END;
        $$""",
    "DROP TRIGGER IF EXISTS audit_events_no_update_delete ON audit_events",
    """CREATE TRIGGER audit_events_no_update_delete BEFORE UPDATE OR DELETE ON audit_events
        FOR EACH ROW EXECUTE FUNCTION audit_events_reject_change()""",
    "DROP TRIGGER IF EXISTS audit_events_no_truncate ON audit_events",
    """CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events
        FOR EACH STATEMENT EXECUTE FUNCTION audit_events_reject_change()""",
]

# Run once by a database administrator for the application role. The grants are the production control;
# the trigger above is a second line of defence for owners who connect with full rights.
ROLE_GRANTS_SQL = [
    "REVOKE UPDATE, DELETE, TRUNCATE ON audit_events FROM PUBLIC",
    "GRANT SELECT, INSERT ON audit_events TO audit_writer",
]

_INSERT_SQL = """INSERT INTO audit_events
    (tenant_id, seq, event_id, digest, occurred_at, actor_id, action, resource_type, outcome, data)
    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb)"""


class PostgresAuditStore:
    """Append-only audit table. Writes for one tenant are serialised by a transaction advisory lock,
    so commit order equals sequence order and paging by seq neither skips nor repeats records."""

    def __init__(self, database_url: str, connect_timeout_s: int = 5, statement_timeout_ms: int = 5000) -> None:
        import psycopg

        self._lock = threading.Lock()
        self._conn = psycopg.connect(
            database_url, autocommit=True, connect_timeout=connect_timeout_s,
            options=f"-c statement_timeout={int(statement_timeout_ms)}",
        )
        for statement in SCHEMA_SQL:
            self._conn.execute(statement)

    def append(self, tenant_id, event_id, digest, build):
        import psycopg

        try:
            with self._lock, self._conn.transaction():
                self._conn.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (tenant_id,))
                found = self._conn.execute(
                    "SELECT digest, data FROM audit_events WHERE tenant_id = %s AND event_id = %s",
                    (tenant_id, event_id),
                ).fetchone()
                if found is not None:
                    if found[0] != digest:
                        raise IdempotencyConflict(event_id)
                    return found[1], False
                last = self._conn.execute(
                    "SELECT seq, data->>'hash' FROM audit_events WHERE tenant_id = %s ORDER BY seq DESC LIMIT 1",
                    (tenant_id,),
                ).fetchone()
                prev_hash, seq = (last[1], last[0] + 1) if last else (GENESIS, 1)
                record = build(prev_hash, seq)
                self._conn.execute(_INSERT_SQL, (
                    tenant_id, seq, event_id, digest, datetime.fromisoformat(record["occurred_at"]),
                    record.get("actor_id"), record["action"], record["resource_type"], record["outcome"],
                    json.dumps(record),
                ))
                return record, True
        except psycopg.OperationalError as exc:
            raise AuditStoreUnavailable(str(exc)) from exc

    def query(self, tenant_id, filters, before_seq, limit):
        import psycopg

        clauses = ["tenant_id = %s"]
        params: list[Any] = [tenant_id]
        for column in ("actor_id", "action", "resource_type", "outcome"):
            value = getattr(filters, column)
            if value is not None:
                clauses.append(f"{column} = %s")  # column names are fixed above, never user input
                params.append(value)
        if filters.occurred_from is not None:
            clauses.append("occurred_at >= %s")
            params.append(filters.occurred_from)
        if filters.occurred_to is not None:
            clauses.append("occurred_at < %s")
            params.append(filters.occurred_to)
        if before_seq is not None:
            clauses.append("seq < %s")
            params.append(before_seq)
        sql = "SELECT data FROM audit_events WHERE " + " AND ".join(clauses) + " ORDER BY seq DESC LIMIT %s"
        params.append(limit)
        try:
            with self._lock:
                return [row[0] for row in self._conn.execute(sql, params).fetchall()]
        except psycopg.OperationalError as exc:
            raise AuditStoreUnavailable(str(exc)) from exc

    def chain(self, tenant_id):
        import psycopg

        try:
            with self._lock:
                rows = self._conn.execute(
                    "SELECT data FROM audit_events WHERE tenant_id = %s ORDER BY seq", (tenant_id,)
                ).fetchall()
            return [row[0] for row in rows]
        except psycopg.OperationalError as exc:
            raise AuditStoreUnavailable(str(exc)) from exc


class ExportSink(Protocol):
    """Write-once object storage for exported CSV files. There is no overwrite and no delete."""

    def put_once(self, key: str, body: bytes, retain_until: datetime) -> None: ...


class MemoryExportSink:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._objects: dict[str, tuple[bytes, datetime]] = {}

    def put_once(self, key, body, retain_until):
        with self._lock:
            if key in self._objects:
                raise ExportExists(key)
            self._objects[key] = (body, retain_until)

    def get(self, key: str) -> tuple[bytes, datetime] | None:
        with self._lock:
            return self._objects.get(key)


class S3ExportSink:
    """S3 with Object Lock (COMPLIANCE mode) and SSE-KMS. Conditional write refuses overwrites. Not exercised offline."""

    def __init__(self, bucket: str, kms_key_id: str | None = None, region: str = "us-east-1") -> None:
        import boto3
        from botocore.config import Config

        self._bucket = bucket
        self._kms_key_id = kms_key_id
        self._s3 = boto3.client(
            "s3", region_name=region,
            config=Config(connect_timeout=5, read_timeout=15, retries={"max_attempts": 3, "mode": "standard"}),
        )

    def put_once(self, key, body, retain_until):
        from botocore.exceptions import ClientError

        args: dict[str, Any] = {
            "Bucket": self._bucket, "Key": key, "Body": body, "ContentType": "text/csv",
            "ObjectLockMode": "COMPLIANCE", "ObjectLockRetainUntilDate": retain_until, "IfNoneMatch": "*",
        }
        if self._kms_key_id:
            args.update(ServerSideEncryption="aws:kms", SSEKMSKeyId=self._kms_key_id)
        try:
            self._s3.put_object(**args)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in ("PreconditionFailed", "ConditionalRequestConflict"):
                raise ExportExists(key) from exc
            raise


def build_stores(settings) -> tuple[Any, ExportSink]:
    store = (PostgresAuditStore(settings.database_url, settings.db_connect_timeout_seconds,
                                settings.db_statement_timeout_ms)
             if settings.database_url else MemoryAuditStore())
    sink = (S3ExportSink(settings.export_bucket, settings.export_kms_key_id, settings.aws_region)
            if settings.export_bucket else MemoryExportSink())
    return store, sink
