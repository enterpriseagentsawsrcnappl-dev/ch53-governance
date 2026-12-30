"""Acceptance criterion: pagination returns no duplicates or gaps while new records are added."""

from datetime import datetime, timedelta, timezone

import pytest

from app.tools import AuditError, list_records, make_filters
from tests.unit.conftest import TENANT, write


def _collect(log, cursor=None, limit=5, **filters):
    seen, pages = [], 0
    while True:
        page = list_records(log, TENANT, make_filters(**filters), limit, cursor)
        seen += [r["seq"] for r in page["items"]]
        pages += 1
        cursor = page["next_cursor"]
        if cursor is None:
            return seen, pages


def test_list_is_newest_first_and_complete(log):
    write(log, 12)
    seen, pages = _collect(log, limit=5)
    assert seen == list(range(12, 0, -1))
    assert pages == 3


def test_pagination_has_no_duplicates_or_gaps_while_new_records_arrive(log):
    write(log, 10)
    first = list_records(log, TENANT, make_filters(), 4, None)
    seen = [r["seq"] for r in first["items"]]
    cursor = first["next_cursor"]
    # New records are written while the reader is part-way through the list.
    write(log, 5, start=10)
    while cursor is not None:
        page = list_records(log, TENANT, make_filters(), 4, cursor)
        seen += [r["seq"] for r in page["items"]]
        cursor = page["next_cursor"]
    assert len(seen) == len(set(seen)), "duplicate records across pages"
    assert seen == list(range(10, 0, -1)), "gap in the snapshot the reader started from"


def test_filters_by_actor_action_outcome_and_time_range(log):
    write(log, 3, actor="svc-a", outcome="success")
    write(log, 2, actor="svc-b", outcome="denied", action="tool.denied", start=3)
    assert len(_collect(log, actor_id="svc-a")[0]) == 3
    assert len(_collect(log, outcome="denied")[0]) == 2
    assert len(_collect(log, action="tool.denied", actor_id="svc-b")[0]) == 2
    now = datetime.now(timezone.utc)
    assert len(_collect(log, occurred_from=now + timedelta(days=1))[0]) == 0
    assert len(_collect(log, occurred_to=now + timedelta(days=1))[0]) == 5


def test_naive_filter_times_are_treated_as_utc(log):
    write(log, 1)
    naive_past = datetime(2000, 1, 1)
    assert len(_collect(log, occurred_from=naive_past)[0]) == 1


def test_limit_is_clamped_to_the_supported_range(log):
    write(log, 3)
    assert len(list_records(log, TENANT, make_filters(), 0, None)["items"]) == 1
    assert len(list_records(log, TENANT, make_filters(), 10_000, None)["items"]) == 3


def test_malformed_cursor_is_rejected(log):
    with pytest.raises(AuditError) as exc:
        list_records(log, TENANT, make_filters(), 5, "not-a-cursor!!")
    assert exc.value.status == 422 and exc.value.code == "invalid_cursor"


@pytest.mark.parametrize("payload", ['{"seq": 0}', '{"seq": true}', '{"seq": "3"}', '{"other": 1}', '[1]'])
def test_cursor_with_bad_payload_is_rejected(log, payload):
    import base64
    cursor = base64.urlsafe_b64encode(payload.encode()).decode()
    with pytest.raises(AuditError) as exc:
        list_records(log, TENANT, make_filters(), 5, cursor)
    assert exc.value.code == "invalid_cursor"


def test_other_tenants_records_are_not_listed(log):
    write(log, 2, tenant="tenant-other")
    write(log, 1)
    seen, _ = _collect(log)
    assert seen == [1]
