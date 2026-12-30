"""Acceptance criterion: each governed action produces exactly one record."""

import pytest

from app.agent import governed
from app.store import AuditStoreUnavailable, MemoryAuditStore
from app.tools import AuditError, AuditLog
from tests.unit.conftest import TENANT


def _governed(log, **kw):
    return governed(log, tenant_id=TENANT, actor_id="svc-tools", action="tool.invoke", resource_type="tool",
                    resource_id="ticket.create", trace_id="tr-9", **kw)


def test_successful_action_writes_exactly_one_success_record(log, store):
    with _governed(log) as state:
        state["event"] = {"ticket": "TKT-1"}
    chain = store.chain(TENANT)
    assert len(chain) == 1
    assert chain[0]["outcome"] == "success" and chain[0]["event"] == {"ticket": "TKT-1"}
    assert state["record"]["hash"] == chain[0]["hash"]


def test_each_call_produces_its_own_record(log, store):
    for _ in range(5):
        with _governed(log):
            pass
    assert len(store.chain(TENANT)) == 5


def test_denied_action_records_denied_and_the_body_can_skip_the_work(log, store):
    performed = []
    with _governed(log) as state:
        state["outcome"] = "denied"
        state["event"] = {"reason": "approval_missing"}
    assert performed == [] and store.chain(TENANT)[0]["outcome"] == "denied"


def test_failed_action_records_failure_and_reraises_without_the_message(log, store):
    with pytest.raises(RuntimeError):
        with _governed(log):
            raise RuntimeError("card 9999 8888 7777 6666 rejected")
    chain = store.chain(TENANT)
    assert len(chain) == 1
    assert chain[0]["outcome"] == "failure"
    assert chain[0]["event"] == {"error": "RuntimeError"}


def test_unrecordable_success_is_raised_not_reported_as_success(log):
    class Down(MemoryAuditStore):
        def append(self, *args):
            raise AuditStoreUnavailable("down")

    down_log = AuditLog(Down(), attempts=2, retry_delay=0, sleep=lambda _s: None)
    with pytest.raises(AuditError) as exc:
        with _governed(down_log):
            pass
    assert exc.value.status == 503


def test_governed_action_records_the_trace_and_resource(log, store):
    with _governed(log):
        pass
    rec = store.chain(TENANT)[0]
    assert rec["trace_id"] == "tr-9" and rec["resource_id"] == "ticket.create" and rec["actor_id"] == "svc-tools"
