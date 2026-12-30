"""Acceptance criterion: an export's row count equals the filtered list count. Also CSV safety,
write-once export storage, and chain verification (altered, missing and reordered records)."""

import csv
import hashlib
import io
import json
from datetime import datetime, timedelta, timezone

import pytest

from app.store import ExportExists, MemoryExportSink
from app.tools import (AuditError, export_csv_text, export_rows, make_filters, store_export, verify_chain,
                       CSV_COLUMNS)
from tests.unit.conftest import TENANT, write


def _list_count(log, **filters):
    from tests.unit.test_pagination import _collect
    return len(_collect(log, **filters)[0])


@pytest.mark.parametrize("filters", [{}, {"outcome": "denied"}, {"actor_id": "svc-a"}])
def test_export_row_count_equals_filtered_list_count(log, filters):
    write(log, 7, actor="svc-a", outcome="success")
    write(log, 4, actor="svc-b", outcome="denied", start=7)
    rows = export_rows(log, TENANT, make_filters(**filters), max_rows=1000)
    assert len(rows) == _list_count(log, **filters)


def test_export_crosses_page_boundaries_without_losing_rows(log):
    write(log, 1203)
    rows = export_rows(log, TENANT, make_filters(), max_rows=5000)
    assert len(rows) == 1203 and len({r["seq"] for r in rows}) == 1203


def test_export_is_refused_above_the_row_limit(log):
    write(log, 10)
    with pytest.raises(AuditError) as exc:
        export_rows(log, TENANT, make_filters(), max_rows=5)
    assert exc.value.status == 413 and exc.value.code == "export_too_large"


def test_csv_has_header_and_one_line_per_record(log):
    write(log, 3)
    rows = list(csv.reader(io.StringIO(export_csv_text(export_rows(log, TENANT, make_filters(), 100)))))
    assert rows[0] == CSV_COLUMNS
    assert len(rows) == 4


def test_csv_with_no_records_is_only_the_header(log):
    rows = list(csv.reader(io.StringIO(export_csv_text([]))))
    assert rows == [CSV_COLUMNS]


def test_csv_guards_against_spreadsheet_formula_cells(log):
    log.record(tenant_id=TENANT, actor_id="=HYPERLINK(\"x\")", action="x.y", resource_type="r",
               outcome="success", resource_id="@cmd", trace_id="+1", event={"note": "a, \"b\""})
    row = list(csv.reader(io.StringIO(export_csv_text(export_rows(log, TENANT, make_filters(), 10)))))[1]
    assert row[2] == "'=HYPERLINK(\"x\")" and row[5] == "'@cmd" and row[7] == "'+1"
    assert json.loads(row[8]) == {"note": 'a, "b"'}


def test_store_export_writes_once_with_retention_and_hash(log, sink, settings):
    write(log, 5)
    result = store_export(log, sink, tenant_id=TENANT, actor_id="compliance-1", filters=make_filters(),
                          max_rows=settings.max_export_rows, retention_days=settings.export_retention_days)
    body, retain_until = sink.get(result["key"])
    assert result["row_count"] == 5
    assert result["sha256"] == hashlib.sha256(body).hexdigest()
    horizon = datetime.now(timezone.utc) + timedelta(days=settings.export_retention_days)
    assert abs((retain_until - horizon).total_seconds()) < 60
    assert result["key"].startswith(f"{TENANT}/") and result["key"].endswith(".csv")


def test_export_is_recorded_as_a_governed_action(log, sink, settings, store):
    write(log, 2)
    store_export(log, sink, tenant_id=TENANT, actor_id="compliance-1", filters=make_filters(),
                 max_rows=100, retention_days=30)
    last = store.chain(TENANT)[-1]
    assert last["action"] == "audit.export.store" and last["event"]["row_count"] == 2


def test_memory_export_sink_refuses_overwrite():
    sink = MemoryExportSink()
    sink.put_once("t/a.csv", b"x", datetime.now(timezone.utc))
    with pytest.raises(ExportExists):
        sink.put_once("t/a.csv", b"y", datetime.now(timezone.utc))
    assert sink.get("t/a.csv")[0] == b"x"


def test_verify_reports_an_intact_chain(log):
    write(log, 4)
    result = verify_chain(log, TENANT)
    assert result["ok"] is True and result["records_checked"] == 4 and result["first_error"] is None


def test_verify_of_an_empty_tenant_is_ok(log):
    assert verify_chain(log, "nobody") == {"ok": True, "records_checked": 0,
                                           "head_hash": "0" * 64, "first_error": None}


def test_verify_detects_an_altered_record(log, store):
    write(log, 3)
    store._rows[TENANT][1]["outcome"] = "success-altered"
    result = verify_chain(log, TENANT)
    assert result["ok"] is False and result["first_error"]["seq"] == 2
    assert result["first_error"]["reason"] == "record content altered"
    assert result["records_checked"] == 1


def test_verify_detects_a_deleted_record_as_a_sequence_gap(log, store):
    write(log, 3)
    del store._rows[TENANT][1]
    result = verify_chain(log, TENANT)
    assert result["ok"] is False and result["first_error"]["reason"] == "sequence gap or reordered record"


def test_verify_detects_a_reordered_record(log, store):
    write(log, 3)
    rows = store._rows[TENANT]
    rows[0], rows[1] = rows[1], rows[0]
    assert verify_chain(log, TENANT)["ok"] is False


def test_verify_detects_a_broken_link(log, store):
    write(log, 2)
    store._rows[TENANT][1]["prev_hash"] = "f" * 64
    result = verify_chain(log, TENANT)
    assert result["first_error"]["reason"] == "broken link to the previous record"


def test_export_key_collision_is_reported_as_conflict(log, settings):
    from app.tools import AuditError

    class Collides:
        def put_once(self, key, body, retain_until):
            raise ExportExists(key)

    write(log, 1)
    with pytest.raises(AuditError) as exc:
        store_export(log, Collides(), tenant_id=TENANT, actor_id="c", filters=make_filters(),
                     max_rows=10, retention_days=1)
    assert exc.value.status == 409 and exc.value.code == "export_exists"
