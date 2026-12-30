"""Acceptance criterion: no update or delete path exists in the code or the IAM policy (tested)."""

import json
import re
from pathlib import Path

from app import store as store_module
from app.store import MemoryAuditStore, PostgresAuditStore, ROLE_GRANTS_SQL, SCHEMA_SQL
from app.tools import AuditLog

ROOT = Path(__file__).resolve().parents[2]
FORBIDDEN_VERBS = ("update", "delete", "remove", "edit", "purge", "truncate", "set", "put", "modify", "drop")


def _public_methods(cls):
    return {name for name in dir(cls) if not name.startswith("_") and callable(getattr(cls, name))}


def test_audit_log_public_surface_has_no_update_or_delete():
    assert _public_methods(AuditLog) == {"record", "query", "chain"}


def test_store_public_surfaces_have_no_update_or_delete():
    for cls in (MemoryAuditStore, PostgresAuditStore):
        methods = _public_methods(cls)
        assert methods == {"append", "query", "chain"}, cls.__name__
        assert not any(v in name for name in methods for v in FORBIDDEN_VERBS), cls.__name__


def test_store_protocol_declares_only_append_query_and_chain():
    protocol_methods = {n for n in vars(store_module.AuditStore) if not n.startswith("_")}
    assert protocol_methods == {"append", "query", "chain"}


def test_no_update_or_delete_statement_exists_in_app_code():
    pattern = re.compile(r"\bUPDATE\s+audit_events\b|\bDELETE\s+FROM\s+audit_events\b|\bDO\s+UPDATE\b|\bINSERT\s+OR\s+REPLACE\b",
                         re.IGNORECASE)
    hits = []
    for path in (ROOT / "app").glob("*.py"):
        hits += [f"{path.name}: {m.group(0)}" for m in pattern.finditer(path.read_text())]
    assert hits == []


def test_schema_trigger_refuses_update_delete_and_truncate():
    sql = "\n".join(SCHEMA_SQL)
    assert "BEFORE UPDATE OR DELETE ON audit_events" in sql
    assert "BEFORE TRUNCATE ON audit_events" in sql
    assert "RAISE EXCEPTION" in sql


def test_application_role_is_granted_only_select_and_insert():
    grants = [s for s in ROLE_GRANTS_SQL if s.startswith("GRANT")]
    assert grants == ["GRANT SELECT, INSERT ON audit_events TO audit_writer"]
    assert any("REVOKE UPDATE, DELETE, TRUNCATE" in s for s in ROLE_GRANTS_SQL)


def test_iam_policy_allows_no_update_or_delete_actions():
    policy = json.loads((ROOT / "infra" / "iam" / "audit-writer-policy.json").read_text())
    allowed, denied = [], []
    for statement in policy["Statement"]:
        actions = statement["Action"] if isinstance(statement["Action"], list) else [statement["Action"]]
        (allowed if statement["Effect"] == "Allow" else denied).extend(actions)
    assert allowed, "policy must grant something"
    for action in allowed:
        assert not re.search(r"Delete|Update|Truncate|Bypass|Legal", action), action
    for action in ("s3:DeleteObject", "s3:DeleteObjectVersion", "s3:BypassGovernanceRetention"):
        assert action in denied
