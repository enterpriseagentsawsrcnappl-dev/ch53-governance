import pytest
from fastapi.testclient import TestClient

from app import main
from app.seed import DEMO_TENANT, seed
from app.store import MemoryAuditStore, MemoryExportSink
from app.tools import AuditLog

H_WRITER = {"X-Tenant-Id": DEMO_TENANT, "X-Role": "writer"}
H_AUDITOR = {"X-Tenant-Id": DEMO_TENANT, "X-Role": "auditor"}
H_COMPLIANCE = {"X-Tenant-Id": DEMO_TENANT, "X-Role": "compliance"}


@pytest.fixture
def client(settings):
    log = AuditLog(MemoryAuditStore(), attempts=2, retry_delay=0, sleep=lambda _s: None)
    seed(log)
    main._state.update(settings=settings, log=log, sink=MemoryExportSink())
    return TestClient(main.app)


def _new_record(**overrides):
    body = {"actor_id": "svc-gateway", "action": "tool.succeeded", "resource_type": "tool",
            "resource_id": "ticket.create", "outcome": "success", "event": {"n": 1}}
    body.update(overrides)
    return body


def test_health_endpoints(client):
    assert client.get("/health/live").json() == {"status": "ok"}
    assert client.get("/health/ready").json()["store"] == "memory"


def test_missing_tenant_is_unauthenticated(client):
    r = client.get("/v1/audit/records")
    assert r.status_code == 401 and r.json()["code"] == "unauthenticated"


def test_unknown_or_missing_role_is_denied_by_default(client):
    assert client.get("/v1/audit/records", headers={"X-Tenant-Id": DEMO_TENANT}).json()["code"] == "forbidden"
    r = client.get("/v1/audit/records", headers={"X-Tenant-Id": DEMO_TENANT, "X-Role": "superuser"})
    assert r.status_code == 403


def test_writer_can_write_but_not_read_or_export(client):
    assert client.post("/v1/audit/records", json=_new_record(), headers=H_WRITER).status_code == 201
    assert client.get("/v1/audit/records", headers=H_WRITER).status_code == 403
    assert client.get("/v1/audit/export.csv", headers=H_WRITER).status_code == 403


def test_auditor_can_read_and_verify_but_not_export(client):
    assert client.get("/v1/audit/records", headers=H_AUDITOR).status_code == 200
    assert client.get("/v1/audit/verify", headers=H_AUDITOR).json()["ok"] is True
    assert client.get("/v1/audit/export.csv", headers=H_AUDITOR).status_code == 403
    assert client.post("/v1/audit/exports", json={}, headers=H_AUDITOR).status_code == 403


def test_write_returns_the_sealed_record(client):
    r = client.post("/v1/audit/records", json=_new_record(event_id="api-evt-1"), headers=H_WRITER)
    body = r.json()
    assert r.status_code == 201 and body["seq"] == 9 and body["tenant_id"] == DEMO_TENANT
    assert len(body["hash"]) == 64 and body["event_id"] == "api-evt-1"


def test_write_is_idempotent_on_event_id(client):
    a = client.post("/v1/audit/records", json=_new_record(event_id="api-evt-2"), headers=H_WRITER).json()
    b = client.post("/v1/audit/records", json=_new_record(event_id="api-evt-2"), headers=H_WRITER).json()
    assert a["hash"] == b["hash"]


def test_write_with_different_content_on_same_event_id_is_409(client):
    client.post("/v1/audit/records", json=_new_record(event_id="api-evt-3"), headers=H_WRITER)
    r = client.post("/v1/audit/records", json=_new_record(event_id="api-evt-3", outcome="failure"), headers=H_WRITER)
    assert r.status_code == 409 and r.json()["code"] == "idempotency_conflict"


def test_write_rejects_invalid_body_with_error_envelope(client):
    r = client.post("/v1/audit/records", json=_new_record(outcome="maybe"), headers=H_WRITER)
    assert r.status_code == 422 and r.json()["code"] == "validation_error"


def test_write_rejects_secret_in_event(client):
    r = client.post("/v1/audit/records", json=_new_record(event={"api_key": "x"}), headers=H_WRITER)
    assert r.status_code == 422 and r.json()["code"] == "secret_in_event"


def test_write_rejects_action_name_with_uppercase(client):
    assert client.post("/v1/audit/records", json=_new_record(action="Tool.Run"), headers=H_WRITER).status_code == 422


def test_list_returns_newest_first_with_next_cursor(client):
    r = client.get("/v1/audit/records", params={"limit": 3}, headers=H_AUDITOR)
    body = r.json()
    assert [i["seq"] for i in body["items"]] == [8, 7, 6] and body["next_cursor"]
    nxt = client.get("/v1/audit/records", params={"limit": 3, "cursor": body["next_cursor"]}, headers=H_AUDITOR).json()
    assert [i["seq"] for i in nxt["items"]] == [5, 4, 3]


def test_list_filters_and_limit_validation(client):
    r = client.get("/v1/audit/records", params={"outcome": "denied"}, headers=H_AUDITOR).json()
    assert [i["action"] for i in r["items"]] == ["tool.denied"]
    assert client.get("/v1/audit/records", params={"limit": 500}, headers=H_AUDITOR).status_code == 422
    assert client.get("/v1/audit/records", params={"cursor": "%%%"}, headers=H_AUDITOR).json()["code"] == "invalid_cursor"


def test_records_are_masked_in_api_replies(client):
    listed = client.get("/v1/audit/records", params={"outcome": "failure"}, headers=H_AUDITOR).json()
    assert "person@example.test" not in str(listed)


def test_export_csv_downloads_filtered_rows_and_is_itself_recorded(client):
    r = client.get("/v1/audit/export.csv", params={"outcome": "success"}, headers=H_COMPLIANCE)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/csv")
    lines = r.text.strip().splitlines()
    assert lines[0].startswith("seq,occurred_at,") and len(lines) - 1 == 5
    after = client.get("/v1/audit/verify", headers=H_AUDITOR).json()
    assert after["records_checked"] == 9  # the download itself was recorded


def test_export_csv_row_limit_returns_413(client, settings):
    settings.max_export_rows = 2
    r = client.get("/v1/audit/export.csv", headers=H_COMPLIANCE)
    assert r.status_code == 413 and r.json()["code"] == "export_too_large"


def test_stored_export_returns_count_and_hash(client, settings):
    r = client.post("/v1/audit/exports", json={"action": "tool.denied"}, headers=H_COMPLIANCE)
    body = r.json()
    assert r.status_code == 201 and body["row_count"] == 1 and len(body["sha256"]) == 64
    assert body["key"].startswith(DEMO_TENANT + "/")


def test_verify_endpoint_reports_intact_chain(client):
    body = client.get("/v1/audit/verify", headers=H_AUDITOR).json()
    assert body["ok"] is True and body["records_checked"] == 8 and body["first_error"] is None


def test_openapi_documents_every_route_with_summary_and_tags(client):
    spec = client.get("/openapi.json").json()
    assert set(spec["paths"]) >= {"/v1/audit/records", "/v1/audit/verify", "/v1/audit/export.csv", "/v1/audit/exports"}
    for path, methods in spec["paths"].items():
        for method, op in methods.items():
            assert "summary" in op and op.get("tags"), f"{method} {path}"


def test_no_update_or_delete_method_is_published(client):
    spec = client.get("/openapi.json").json()
    methods = {m for ops in spec["paths"].values() for m in ops}
    assert methods <= {"get", "post"}


def test_swagger_ui_is_served(client):
    assert client.get("/docs").status_code == 200


def test_lifespan_starts_with_memory_store_and_seeds_demo_records(monkeypatch):
    monkeypatch.delenv("GOVERNANCE_DATABASE_URL", raising=False)
    monkeypatch.delenv("GOVERNANCE_EXPORT_BUCKET", raising=False)
    from app.config import get_settings
    get_settings.cache_clear()
    with TestClient(main.app) as c:
        assert c.get("/health/ready").json() == {"status": "ok", "store": "memory", "exports": "memory"}
        r = c.get("/v1/audit/verify", headers=H_AUDITOR)
        assert r.json()["records_checked"] == 8
    get_settings.cache_clear()
