import pytest

from app.config import Settings
from app.store import MemoryAuditStore, MemoryExportSink
from app.tools import AuditLog

TENANT = "tenant-test"


@pytest.fixture
def store():
    return MemoryAuditStore()


@pytest.fixture
def sink():
    return MemoryExportSink()


@pytest.fixture
def log(store):
    return AuditLog(store, attempts=3, retry_delay=0, sleep=lambda _seconds: None)


@pytest.fixture
def settings():
    return Settings(max_export_rows=1000, export_retention_days=30, seed_demo=False)


def write(log, n=1, tenant=TENANT, outcome="success", actor="svc-test", action="tool.succeeded", start=0):
    """Write n records with fresh event ids and return them in write order."""
    return [log.record(tenant_id=tenant, actor_id=actor, action=action, resource_type="tool",
                       resource_id=f"res-{start + i}", outcome=outcome, trace_id=f"tr-{start + i}",
                       event={"index": start + i}) for i in range(n)]
