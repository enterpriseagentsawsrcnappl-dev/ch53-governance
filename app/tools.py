"""Plain-Python tools: the only place audit side effects happen.

Every record is sealed into a per-tenant hash chain (prev_hash -> hash). `AuditLog` is the single
write path and exposes no update or delete. `verify_chain` detects altered, missing or reordered
records. Masking and secret checks run before anything is stored.
"""

from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from app.store import GENESIS, AuditFilters, AuditStoreUnavailable, ExportExists, IdempotencyConflict

OUTCOMES = frozenset({"success", "failure", "denied"})
ROLE_CAPABILITIES: dict[str, frozenset[str]] = {
    "writer": frozenset({"records:write"}),
    "auditor": frozenset({"records:read", "chain:verify"}),
    "compliance": frozenset({"records:read", "chain:verify", "export:download", "export:store"}),
}
MAX_EVENT_BYTES = 4096
EXPORT_PAGE = 500
CSV_COLUMNS = ["seq", "occurred_at", "actor_id", "action", "resource_type", "resource_id",
               "outcome", "trace_id", "event", "hash"]

SECRET_KEY = re.compile(r"password|passwd|secret|token|api[_-]?key|authorization|credential", re.IGNORECASE)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
CARD = re.compile(r"\b(?:\d[ -]?){12,18}\d\b")
PHONE = re.compile(r"\+?\d{1,3}[ -]?\(?\d{3}\)?[ -]?\d{3}[ -]?\d{4}\b")


class AuditError(Exception):
    """An error with an HTTP-style status and the {"code", "message"} envelope."""

    def __init__(self, status: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


# ---------- masking, secrets and canonical form ----------

def mask_text(text: str) -> str:
    text = EMAIL.sub("[masked-email]", text)
    text = CARD.sub("[masked-card]", text)
    return PHONE.sub("[masked-phone]", text)


def mask_value(value: Any) -> Any:
    if isinstance(value, str):
        return mask_text(value)
    if isinstance(value, dict):
        return {str(k): mask_value(v) for k, v in value.items()}
    if isinstance(value, list):
        return [mask_value(v) for v in value]
    return value


def _reject_secret_keys(node: Any) -> None:
    if isinstance(node, dict):
        for key, value in node.items():
            if SECRET_KEY.search(str(key)):
                raise AuditError(422, "secret_in_event", "event keys must not name secrets or credentials")
            _reject_secret_keys(value)
    elif isinstance(node, list):
        for item in node:
            _reject_secret_keys(item)


def _canonical(obj: Any) -> str:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str)


def check_event(event: Any) -> dict[str, Any]:
    if not isinstance(event, dict):
        raise AuditError(422, "invalid_event", "event must be a JSON object")
    _reject_secret_keys(event)
    clean = json.loads(_canonical(mask_value(event)))
    if len(_canonical(clean).encode("utf-8")) > MAX_EVENT_BYTES:
        raise AuditError(422, "event_too_large", f"event must be at most {MAX_EVENT_BYTES} bytes")
    return clean


def seal(prev_hash: str, body: dict[str, Any]) -> dict[str, Any]:
    digest_input = prev_hash + "|" + _canonical(body)
    return {**body, "prev_hash": prev_hash, "hash": hashlib.sha256(digest_input.encode("utf-8")).hexdigest()}


def _content_digest(fields: dict[str, Any]) -> str:
    return hashlib.sha256(_canonical(fields).encode("utf-8")).hexdigest()


def make_filters(actor_id=None, action=None, resource_type=None, outcome=None,
                 occurred_from: datetime | None = None, occurred_to: datetime | None = None) -> AuditFilters:
    def utc(value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)

    return AuditFilters(actor_id, action, resource_type, outcome, utc(occurred_from), utc(occurred_to))


def authorize(role: str | None, capability: str) -> None:
    """Deny by default: a missing or unknown role has no capabilities."""
    if role is None or capability not in ROLE_CAPABILITIES.get(role, frozenset()):
        raise AuditError(403, "forbidden", f"role {role!r} may not perform {capability}")


# ---------- the single write path ----------

class AuditLog:
    """The only write path for audit records. Public surface: record, query, chain. No update or delete."""

    def __init__(self, store, *, attempts: int = 3, retry_delay: float = 0.2,
                 sleep: Callable[[float], None] = time.sleep) -> None:
        if attempts < 1:
            raise ValueError("attempts must be at least 1")
        self._store = store
        self._attempts = attempts
        self._retry_delay = retry_delay
        self._sleep = sleep

    def record(self, *, tenant_id: str, actor_id: str | None, action: str, resource_type: str,
               outcome: str, resource_id: str | None = None, trace_id: str | None = None,
               event: dict[str, Any] | None = None, event_id: str | None = None) -> dict[str, Any]:
        if not tenant_id:
            raise AuditError(401, "unauthenticated", "tenant is required")
        if outcome not in OUTCOMES:
            raise AuditError(422, "invalid_outcome", "outcome must be success, failure or denied")
        clean_event = check_event(event if event is not None else {})
        event_id = event_id or str(uuid.uuid4())
        fields = {"actor_id": actor_id, "action": action, "resource_type": resource_type,
                  "resource_id": resource_id, "outcome": outcome, "trace_id": trace_id, "event": clean_event}
        digest = _content_digest(fields)
        occurred_at = datetime.now(timezone.utc).isoformat()

        def build(prev_hash: str, seq: int) -> dict[str, Any]:
            body = {"tenant_id": tenant_id, "seq": seq, "event_id": event_id, "digest": digest,
                    "occurred_at": occurred_at, **fields}
            return seal(prev_hash, body)

        for attempt in range(1, self._attempts + 1):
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
                         "audit record could not be written; the action is not reported as successful")

    def query(self, tenant_id: str, filters: AuditFilters, before_seq: int | None, limit: int) -> list[dict]:
        return self._store.query(tenant_id, filters, before_seq, limit)

    def chain(self, tenant_id: str) -> list[dict]:
        return self._store.chain(tenant_id)


# ---------- reads: keyset pagination, export, verification ----------

def _encode_cursor(seq: int) -> str:
    return base64.urlsafe_b64encode(json.dumps({"seq": seq}).encode("utf-8")).decode("ascii")


def _decode_cursor(cursor: str) -> int:
    try:
        seq = json.loads(base64.urlsafe_b64decode(cursor.encode("ascii")).decode("utf-8"))["seq"]
    except (ValueError, KeyError, TypeError) as exc:
        raise AuditError(422, "invalid_cursor", "cursor is malformed") from exc
    if not isinstance(seq, int) or isinstance(seq, bool) or seq < 1:
        raise AuditError(422, "invalid_cursor", "cursor is malformed")
    return seq


def list_records(log: AuditLog, tenant_id: str, filters: AuditFilters,
                 limit: int = 50, cursor: str | None = None) -> dict[str, Any]:
    """Newest first. Pages are keyed on seq, so records added at the head never shift older pages."""
    limit = max(1, min(limit, 200))
    before = _decode_cursor(cursor) if cursor else None
    rows = log.query(tenant_id, filters, before, limit + 1)
    page = rows[:limit]
    next_cursor = _encode_cursor(page[-1]["seq"]) if len(rows) > limit else None
    return {"items": page, "next_cursor": next_cursor}


def export_rows(log: AuditLog, tenant_id: str, filters: AuditFilters, max_rows: int) -> list[dict]:
    """Every record matching the filters, using the same query as list_records."""
    rows: list[dict] = []
    before: int | None = None
    while True:
        batch = log.query(tenant_id, filters, before, EXPORT_PAGE)
        rows.extend(batch)
        if len(rows) > max_rows:
            raise AuditError(413, "export_too_large", f"more than {max_rows} records match; narrow the filters")
        if len(batch) < EXPORT_PAGE:
            return rows
        before = batch[-1]["seq"]


def _csv_cell(value: Any) -> str:
    if value is None:
        return ""
    text = _canonical(value) if isinstance(value, (dict, list)) else str(value)
    # Spreadsheet formula guard: a cell that starts with these characters is shown as text.
    return "'" + text if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


def export_csv_text(rows: list[dict]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(CSV_COLUMNS)
    for row in rows:
        writer.writerow([_csv_cell(row.get(column)) for column in CSV_COLUMNS])
    return buffer.getvalue()


def store_export(log: AuditLog, sink, *, tenant_id: str, actor_id: str, filters: AuditFilters,
                 max_rows: int, retention_days: int) -> dict[str, Any]:
    rows = export_rows(log, tenant_id, filters, max_rows)
    body = export_csv_text(rows).encode("utf-8")
    sha256 = hashlib.sha256(body).hexdigest()
    export_id = str(uuid.uuid4())
    key = f"{tenant_id}/{export_id}.csv"
    retain_until = datetime.now(timezone.utc) + timedelta(days=retention_days)
    try:
        sink.put_once(key, body, retain_until)
    except ExportExists as exc:
        raise AuditError(409, "export_exists", "export key already exists") from exc
    log.record(tenant_id=tenant_id, actor_id=actor_id, action="audit.export.store", resource_type="export",
               resource_id=export_id, outcome="success",
               event={"row_count": len(rows), "sha256": sha256, "key": key})
    return {"export_id": export_id, "key": key, "row_count": len(rows), "sha256": sha256,
            "retain_until": retain_until}


def verify_chain(log: AuditLog, tenant_id: str) -> dict[str, Any]:
    """Walk the tenant's chain from the first record. Reports the first break found.

    A deleted last record is not detectable from the chain alone; anchor the head hash
    (for example in the exported CSV's sha256 or an external log) to detect tail truncation.
    """
    rows = log.chain(tenant_id)
    prev = GENESIS
    for index, row in enumerate(rows, start=1):
        def fail(reason: str) -> dict[str, Any]:
            return {"ok": False, "records_checked": index - 1, "head_hash": prev,
                    "first_error": {"seq": row.get("seq"), "reason": reason}}

        if row.get("seq") != index:
            return fail("sequence gap or reordered record")
        if row.get("prev_hash") != prev:
            return fail("broken link to the previous record")
        body = {k: v for k, v in row.items() if k not in ("prev_hash", "hash")}
        if seal(prev, body)["hash"] != row.get("hash"):
            return fail("record content altered")
        prev = row["hash"]
    return {"ok": True, "records_checked": len(rows), "head_hash": prev, "first_error": None}
