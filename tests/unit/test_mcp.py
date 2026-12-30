import asyncio

import pytest

from app import mcp_server
from app.config import Settings
from app.seed import DEMO_TENANT, seed
from app.store import MemoryAuditStore, MemoryExportSink
from app.tools import AuditLog


@pytest.fixture
def bound():
    log = AuditLog(MemoryAuditStore(), attempts=2, retry_delay=0, sleep=lambda _s: None)
    seed(log)
    settings = Settings(mcp_tenant_id=DEMO_TENANT, mcp_role="compliance", seed_demo=False)
    mcp_server.bind(log, MemoryExportSink(), settings)
    return settings


def _tool_names():
    return {t.name for t in asyncio.run(mcp_server.mcp.list_tools())}


def test_mcp_server_exposes_the_four_audit_tools():
    assert _tool_names() == {"audit.record", "audit.list", "audit.verify", "audit.export_csv"}


def test_mcp_tool_names_contain_no_update_or_delete():
    assert not any(word in name for name in _tool_names() for word in ("update", "delete", "remove"))


def test_mcp_verify_tool_call_uses_the_bound_log(bound):
    result = asyncio.run(mcp_server.mcp.call_tool("audit.verify", {}))
    assert "'ok': True" in str(result) and "'records_checked': 8" in str(result)


def test_mcp_export_tool_returns_row_count_and_csv(bound):
    result = asyncio.run(mcp_server.mcp.call_tool("audit.export_csv", {"outcome": "denied"}))
    text = str(result)
    assert "row_count" in text and "seq,occurred_at" in text


def test_mcp_record_tool_is_refused_for_compliance_role(bound):
    with pytest.raises(Exception) as exc:
        asyncio.run(mcp_server.mcp.call_tool("audit.record", {
            "actor_id": "svc", "action": "x.y", "resource_type": "r", "outcome": "success"}))
    assert "may not perform records:write" in str(exc.value)


def test_mcp_without_tenant_is_unauthenticated():
    log = AuditLog(MemoryAuditStore(), attempts=1, retry_delay=0)
    mcp_server.bind(log, MemoryExportSink(), Settings(mcp_tenant_id=None, mcp_role="auditor", seed_demo=False))
    with pytest.raises(Exception) as exc:
        asyncio.run(mcp_server.mcp.call_tool("audit.verify", {}))
    assert "GOVERNANCE_MCP_TENANT_ID" in str(exc.value)
