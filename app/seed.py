"""Synthetic demo records only. Identifiers, emails and card numbers are obviously fake.

Event ids are fixed, so seeding twice (for example after a Postgres restart) writes nothing new.
"""

from __future__ import annotations

from app.tools import AuditLog

DEMO_TENANT = "tenant-demo"

DEMO_EVENTS: list[dict] = [
    {"actor_id": "svc-gateway", "action": "auth.succeeded", "resource_type": "session", "resource_id": "sess-0001",
     "outcome": "success", "event": {"method": "oidc"}},
    {"actor_id": "svc-gateway", "action": "auth.failed", "resource_type": "session", "resource_id": "sess-0002",
     "outcome": "failure", "event": {"reason": "bad_signature", "contact": "person@example.test"}},
    {"actor_id": "agent-triage-01", "action": "policy.decided", "resource_type": "tool", "resource_id": "ticket.create",
     "outcome": "success", "event": {"decision": "allow", "risk": "internal_write"}},
    {"actor_id": "agent-triage-01", "action": "tool.succeeded", "resource_type": "tool", "resource_id": "ticket.create",
     "outcome": "success", "event": {"ticket": "TKT-DEMO-001", "card": "9999 8888 7777 6666"}},
    {"actor_id": "user-demo-07", "action": "tool.denied", "resource_type": "tool", "resource_id": "payment.refund",
     "outcome": "denied", "event": {"reason": "approval_missing"}},
    {"actor_id": "admin-demo-02", "action": "tenant.created", "resource_type": "tenant", "resource_id": "tenant-demo-b",
     "outcome": "success", "event": {"plan": "standard"}},
    {"actor_id": "svc-policy", "action": "policy.published", "resource_type": "policy", "resource_id": "pol-demo-12",
     "outcome": "success", "event": {"version": 12}},
    {"actor_id": "svc-retrieval", "action": "tool.failed", "resource_type": "tool", "resource_id": "knowledge.search",
     "outcome": "failure", "event": {"error": "TimeoutError"}},
]


def seed(log: AuditLog, tenant_id: str = DEMO_TENANT) -> int:
    """Write the demo records. Returns the number of records passed in (idempotent on event_id)."""
    for index, item in enumerate(DEMO_EVENTS, start=1):
        log.record(tenant_id=tenant_id, actor_id=item["actor_id"], action=item["action"],
                   resource_type=item["resource_type"], resource_id=item["resource_id"], outcome=item["outcome"],
                   trace_id=f"trace-demo-{index:03d}", event=item["event"], event_id=f"seed-{index:03d}")
    return len(DEMO_EVENTS)
