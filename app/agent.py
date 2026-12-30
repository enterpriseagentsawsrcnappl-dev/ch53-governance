"""Governed-action wrapper. This component has no model and no agent loop, so no LangGraph and no llm.py.

A component wraps each governed action in `governed(...)`. The guarantees:
- exactly one audit record per call, with a fresh event_id per action;
- the body sets state["outcome"] = "denied" when a policy refuses the action, and then does nothing;
- an exception in the body records "failure" (error type only, no message) and is re-raised;
- if the audit write fails, AuditError propagates, so an unrecorded action is never reported as success.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from app.tools import AuditLog


@contextmanager
def governed(log: AuditLog, *, tenant_id: str, actor_id: str, action: str, resource_type: str,
             resource_id: str | None = None, trace_id: str | None = None) -> Iterator[dict[str, Any]]:
    state: dict[str, Any] = {"outcome": "success", "event": {}, "record": None}
    event_id = str(uuid.uuid4())
    common = {"tenant_id": tenant_id, "actor_id": actor_id, "action": action, "resource_type": resource_type,
              "resource_id": resource_id, "trace_id": trace_id, "event_id": event_id}
    try:
        yield state
    except Exception as exc:
        log.record(outcome="failure", event={"error": type(exc).__name__}, **common)
        raise
    state["record"] = log.record(outcome=state["outcome"], event=state["event"], **common)
