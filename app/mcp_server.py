"""MCP server exposing the audit log tools (Model Context Protocol, official Python SDK / FastMCP).

Run over stdio for an MCP client:  python -m app.mcp_server
The tenant and role come from the host's environment (GOVERNANCE_MCP_TENANT_ID and
GOVERNANCE_MCP_ROLE), not from tool arguments, so the model cannot choose its own scope.
Tools call the same functions in app/tools.py as the REST routes.
"""

from __future__ import annotations

from typing import Any

from mcp.server.fastmcp import FastMCP

from app.config import Settings, get_settings
from app.store import build_stores
from app.tools import AuditError, AuditLog, authorize, export_csv_text, export_rows, list_records, make_filters, \
    verify_chain

mcp = FastMCP("audit-log")
_log: AuditLog | None = None
_sink: Any = None
_settings: Settings | None = None


def bind(log: AuditLog, sink: Any, settings: Settings) -> None:
    global _log, _sink, _settings
    _log, _sink, _settings = log, sink, settings


def _context() -> tuple[AuditLog, Settings, str, str | None]:
    global _log, _settings
    if _log is None or _settings is None:
        settings = get_settings()
        store, sink = build_stores(settings)
        bind(AuditLog(store, attempts=settings.write_attempts, retry_delay=settings.write_retry_delay_seconds),
             sink, settings)
    assert _log is not None and _settings is not None
    if not _settings.mcp_tenant_id:
        raise AuditError(401, "unauthenticated", "GOVERNANCE_MCP_TENANT_ID is not set for this MCP host")
    return _log, _settings, _settings.mcp_tenant_id, _settings.mcp_role


@mcp.tool(name="audit.record")
def audit_record(actor_id: str, action: str, resource_type: str, outcome: str, resource_id: str | None = None,
                 trace_id: str | None = None, event: dict[str, Any] | None = None,
                 event_id: str | None = None) -> dict[str, Any]:
    """Append one audit record (role writer). Outcome is success, failure or denied. Secrets are refused."""
    log, _, tenant, role = _context()
    authorize(role, "records:write")
    return log.record(tenant_id=tenant, actor_id=actor_id, action=action, resource_type=resource_type,
                      resource_id=resource_id, outcome=outcome, trace_id=trace_id, event=event, event_id=event_id)


@mcp.tool(name="audit.list")
def audit_list(actor_id: str | None = None, action: str | None = None, resource_type: str | None = None,
               outcome: str | None = None, limit: int = 50, cursor: str | None = None) -> dict[str, Any]:
    """List audit records newest first with keyset pagination (roles auditor, compliance)."""
    log, _, tenant, role = _context()
    authorize(role, "records:read")
    return list_records(log, tenant, make_filters(actor_id, action, resource_type, outcome), limit, cursor)


@mcp.tool(name="audit.verify")
def audit_verify() -> dict[str, Any]:
    """Check the tenant's hash chain for gaps, broken links and altered records."""
    log, _, tenant, role = _context()
    authorize(role, "chain:verify")
    return verify_chain(log, tenant)


@mcp.tool(name="audit.export_csv")
def audit_export_csv(actor_id: str | None = None, action: str | None = None, resource_type: str | None = None,
                     outcome: str | None = None) -> dict[str, Any]:
    """Return the filtered records as CSV text with a row count (role compliance)."""
    log, settings, tenant, role = _context()
    authorize(role, "export:download")
    rows = export_rows(log, tenant, make_filters(actor_id, action, resource_type, outcome), settings.max_export_rows)
    return {"row_count": len(rows), "csv": export_csv_text(rows)}


if __name__ == "__main__":
    mcp.run()
