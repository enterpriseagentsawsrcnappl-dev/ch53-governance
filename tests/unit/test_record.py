"""Record writes: sealing, masking, secret refusal, idempotency, bounded retries and failure reporting."""

import pytest

from app.store import AuditStoreUnavailable, MemoryAuditStore
from app.tools import AuditError, AuditLog, mask_text, seal
from tests.unit.conftest import TENANT, write


def test_record_is_sealed_into_a_chain_from_genesis(log):
    first, second = write(log, 2)
    assert first["seq"] == 1 and first["prev_hash"] == "0" * 64
    assert second["seq"] == 2 and second["prev_hash"] == first["hash"]
    assert len(first["hash"]) == 64


def test_record_stores_actor_action_resource_outcome_and_time(log):
    rec = log.record(tenant_id=TENANT, actor_id="svc-gateway", action="tool.denied", resource_type="tool",
                     resource_id="payment.refund", outcome="denied", trace_id="tr-1", event={"reason": "no_approval"})
    assert (rec["actor_id"], rec["action"], rec["resource_type"], rec["resource_id"], rec["outcome"], rec["trace_id"]) == (
        "svc-gateway", "tool.denied", "tool", "payment.refund", "denied", "tr-1")
    assert rec["occurred_at"].endswith("+00:00")
    assert rec["event"] == {"reason": "no_approval"}


def test_masking_applies_before_storage_and_before_hashing(log, store):
    rec = log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success",
                     event={"note": "mail person@example.test card 9999 8888 7777 6666 call +1 555 010 2030"})
    stored = store.chain(TENANT)[0]["event"]["note"]
    assert "person@example.test" not in stored and "9999 8888" not in stored and "555 010" not in stored
    assert "[masked-email]" in stored and "[masked-card]" in stored and "[masked-phone]" in stored
    assert rec["event"]["note"] == stored


def test_mask_text_leaves_ordinary_text_alone():
    assert mask_text("ticket TKT-DEMO-001 opened") == "ticket TKT-DEMO-001 opened"


@pytest.mark.parametrize("key", ["password", "api_key", "Authorization", "client_secret", "access-token"])
def test_secret_named_keys_are_refused(log, key):
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success",
                   event={"nested": {key: "value"}})
    assert exc.value.status == 422 and exc.value.code == "secret_in_event"


def test_event_must_be_an_object(log):
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success",
                   event=["not", "an", "object"])
    assert exc.value.code == "invalid_event"


def test_oversized_event_is_refused(log):
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success",
                   event={"blob": "x" * 5000})
    assert exc.value.status == 422 and exc.value.code == "event_too_large"


def test_outcome_must_be_one_of_three_values(log):
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="maybe")
    assert exc.value.code == "invalid_outcome"


def test_tenant_is_required(log):
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id="", actor_id="a", action="x.y", resource_type="r", outcome="success")
    assert exc.value.status == 401


def test_same_event_id_twice_writes_exactly_one_record(log, store):
    first = log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success",
                       event={"n": 1}, event_id="evt-1")
    again = log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success",
                       event={"n": 1}, event_id="evt-1")
    assert again["hash"] == first["hash"] and again["seq"] == first["seq"]
    assert len(store.chain(TENANT)) == 1


def test_same_event_id_with_different_content_is_a_conflict(log):
    log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success", event_id="evt-2")
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="failure", event_id="evt-2")
    assert exc.value.status == 409 and exc.value.code == "idempotency_conflict"


class FlakyStore(MemoryAuditStore):
    """Fails the first `failures` writes with AuditStoreUnavailable, then behaves normally."""

    def __init__(self, failures):
        super().__init__()
        self.failures = failures
        self.calls = 0

    def append(self, tenant_id, event_id, digest, build):
        self.calls += 1
        if self.calls <= self.failures:
            raise AuditStoreUnavailable("simulated timeout")
        return super().append(tenant_id, event_id, digest, build)


def test_transient_store_failure_is_retried_and_succeeds():
    store = FlakyStore(failures=2)
    waits = []
    log = AuditLog(store, attempts=3, retry_delay=0.5, sleep=waits.append)
    rec = log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success")
    assert rec["seq"] == 1 and store.calls == 3
    assert waits == [0.5, 1.0]  # bounded exponential backoff


def test_persistent_store_failure_is_reported_never_as_success():
    store = FlakyStore(failures=10)
    log = AuditLog(store, attempts=3, retry_delay=0, sleep=lambda _s: None)
    with pytest.raises(AuditError) as exc:
        log.record(tenant_id=TENANT, actor_id="a", action="x.y", resource_type="r", outcome="success")
    assert exc.value.status == 503 and exc.value.code == "audit_unavailable"
    assert store.calls == 3 and store.chain(TENANT) == []


def test_attempts_must_be_at_least_one():
    with pytest.raises(ValueError):
        AuditLog(MemoryAuditStore(), attempts=0)


def test_seal_is_deterministic_for_the_same_body():
    body = {"tenant_id": "t", "seq": 1, "event": {"a": 1}}
    assert seal("0" * 64, body) == seal("0" * 64, dict(reversed(list(body.items()))))


def test_build_stores_uses_memory_adapters_when_no_urls_are_configured(settings):
    from app.store import MemoryExportSink, build_stores
    store, sink = build_stores(settings)
    assert isinstance(store, MemoryAuditStore) and isinstance(sink, MemoryExportSink)
