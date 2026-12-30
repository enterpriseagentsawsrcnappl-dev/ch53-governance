"""HTTP API for the append-only audit log. Swagger UI is served at /docs, OpenAPI at /openapi.json.

Tenant and role come from headers set by the gateway (X-Tenant-Id, X-Role), never from the body.
There is no PUT, PATCH or DELETE route anywhere in this API.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Literal

from fastapi import Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from app import mcp_server
from app.config import Settings, get_settings
from app.seed import seed
from app.store import build_stores
from app.tools import AuditError, AuditLog, authorize, export_csv_text, export_rows, list_records, make_filters, \
    store_export, verify_chain

_state: dict[str, Any] = {}
Outcome = Literal["success", "failure", "denied"]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    store, sink = build_stores(settings)
    log = AuditLog(store, attempts=settings.write_attempts, retry_delay=settings.write_retry_delay_seconds)
    if settings.seed_demo:
        seed(log)
    _state.update(settings=settings, log=log, sink=sink)
    mcp_server.bind(log, sink, settings)
    yield


app = FastAPI(
    title="Append-Only Audit Log and Export (ch53)",
    version="0.1.0",
    description="Records governed actions in a hash-chained log with no update or delete path. "
                "Auditors page through records, verify the chain, and export filtered CSV under write-once retention.",
    lifespan=lifespan,
)


class RecordIn(BaseModel):
    actor_id: str = Field(min_length=1, max_length=120, description="Who acted: a user or service id, never a name.",
                          examples=["svc-gateway"])
    action: str = Field(min_length=1, max_length=120, pattern=r"^[a-z][a-z0-9_.]*$", examples=["tool.succeeded"])
    resource_type: str = Field(min_length=1, max_length=80, examples=["tool"])
    resource_id: str | None = Field(default=None, max_length=200, examples=["ticket.create"])
    outcome: Outcome
    trace_id: str | None = Field(default=None, max_length=100)
    event: dict[str, Any] = Field(default_factory=dict,
                                  description="Identifiers, digests and decisions only. No prompts, documents or secrets.")
    event_id: str | None = Field(default=None, max_length=100,
                                 description="Idempotency key. Retrying with the same key returns the same record.")


class RecordOut(BaseModel):
    tenant_id: str
    seq: int = Field(description="Position in the tenant's chain, starting at 1.")
    event_id: str
    digest: str
    occurred_at: str
    actor_id: str | None
    action: str
    resource_type: str
    resource_id: str | None
    outcome: str
    trace_id: str | None
    event: dict[str, Any]
    prev_hash: str
    hash: str


class PageOut(BaseModel):
    items: list[RecordOut]
    next_cursor: str | None = Field(description="Pass as ?cursor= to fetch the next page; null on the last page.")


class VerifyOut(BaseModel):
    ok: bool
    records_checked: int
    head_hash: str
    first_error: dict[str, Any] | None


class ExportIn(BaseModel):
    actor_id: str | None = Field(default=None, max_length=120)
    action: str | None = Field(default=None, max_length=120)
    resource_type: str | None = Field(default=None, max_length=80)
    outcome: Outcome | None = None
    occurred_from: datetime | None = None
    occurred_to: datetime | None = None


class ExportOut(BaseModel):
    export_id: str
    key: str
    row_count: int
    sha256: str
    retain_until: datetime


class ErrorOut(BaseModel):
    code: str
    message: str


ERRORS = {401: {"model": ErrorOut}, 403: {"model": ErrorOut}, 422: {"model": ErrorOut}}


def get_tenant(request: Request) -> str:
    tenant = request.headers.get("X-Tenant-Id")
    if not tenant:
        raise AuditError(401, "unauthenticated", "X-Tenant-Id header is required")
    return tenant


def get_role(request: Request) -> str | None:
    return request.headers.get("X-Role")


def get_log() -> AuditLog:
    return _state["log"]


def get_settings_dep() -> Settings:
    return _state["settings"]


@app.exception_handler(AuditError)
async def audit_error(_request: Request, exc: AuditError) -> JSONResponse:
    return JSONResponse(status_code=exc.status, content={"code": exc.code, "message": exc.message})


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    message = "; ".join(f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors())
    return JSONResponse(status_code=422, content={"code": "validation_error", "message": message})


@app.get("/health/live", tags=["health"], summary="Liveness probe")
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/ready", tags=["health"], summary="Readiness probe")
def ready(settings: Settings = Depends(get_settings_dep)) -> dict[str, str]:
    return {"status": "ok", "store": "postgres" if settings.database_url else "memory",
            "exports": "s3-object-lock" if settings.export_bucket else "memory"}


@app.post("/v1/audit/records", response_model=RecordOut, status_code=201, tags=["audit records"],
          summary="Write one audit record (platform components, role writer)", responses=ERRORS)
def write_record(body: RecordIn, tenant: str = Depends(get_tenant), role: str | None = Depends(get_role),
                 log: AuditLog = Depends(get_log)) -> RecordOut:
    authorize(role, "records:write")
    record = log.record(tenant_id=tenant, actor_id=body.actor_id, action=body.action,
                        resource_type=body.resource_type, resource_id=body.resource_id, outcome=body.outcome,
                        trace_id=body.trace_id, event=body.event, event_id=body.event_id)
    return RecordOut(**record)


@app.get("/v1/audit/records", response_model=PageOut, tags=["audit records"],
         summary="List records newest first, with keyset pagination and filters (roles auditor, compliance)",
         responses=ERRORS)
def list_audit_records(
    actor_id: str | None = Query(default=None, max_length=120),
    action: str | None = Query(default=None, max_length=120),
    resource_type: str | None = Query(default=None, max_length=80),
    outcome: Outcome | None = Query(default=None),
    occurred_from: datetime | None = Query(default=None),
    occurred_to: datetime | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    cursor: str | None = Query(default=None, max_length=200),
    tenant: str = Depends(get_tenant), role: str | None = Depends(get_role), log: AuditLog = Depends(get_log),
) -> PageOut:
    authorize(role, "records:read")
    filters = make_filters(actor_id, action, resource_type, outcome, occurred_from, occurred_to)
    page = list_records(log, tenant, filters, limit, cursor)
    return PageOut(items=[RecordOut(**r) for r in page["items"]], next_cursor=page["next_cursor"])


@app.get("/v1/audit/verify", response_model=VerifyOut, tags=["integrity"],
         summary="Verify the tenant's hash chain is complete and unaltered (roles auditor, compliance)",
         responses=ERRORS)
def verify(tenant: str = Depends(get_tenant), role: str | None = Depends(get_role),
           log: AuditLog = Depends(get_log)) -> VerifyOut:
    authorize(role, "chain:verify")
    return VerifyOut(**verify_chain(log, tenant))


@app.get("/v1/audit/export.csv", response_class=Response, tags=["exports"],
         summary="Download filtered records as CSV (role compliance). The download is itself recorded.",
         responses={200: {"content": {"text/csv": {}}, "description": "CSV with a header row"},
                    413: {"model": ErrorOut}, **ERRORS})
def download_export(
    actor_id: str | None = Query(default=None, max_length=120),
    action: str | None = Query(default=None, max_length=120),
    resource_type: str | None = Query(default=None, max_length=80),
    outcome: Outcome | None = Query(default=None),
    occurred_from: datetime | None = Query(default=None),
    occurred_to: datetime | None = Query(default=None),
    tenant: str = Depends(get_tenant), role: str | None = Depends(get_role),
    log: AuditLog = Depends(get_log), settings: Settings = Depends(get_settings_dep),
) -> Response:
    authorize(role, "export:download")
    filters = make_filters(actor_id, action, resource_type, outcome, occurred_from, occurred_to)
    rows = export_rows(log, tenant, filters, settings.max_export_rows)
    log.record(tenant_id=tenant, actor_id=role, action="audit.export.download", resource_type="export",
               resource_id=None, outcome="success", event={"row_count": len(rows)})
    return Response(content=export_csv_text(rows), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="audit-export.csv"'})


@app.post("/v1/audit/exports", response_model=ExportOut, status_code=201, tags=["exports"],
          summary="Store a filtered CSV export under write-once retention (role compliance)", responses=ERRORS)
def create_export(body: ExportIn, tenant: str = Depends(get_tenant), role: str | None = Depends(get_role),
                  log: AuditLog = Depends(get_log), settings: Settings = Depends(get_settings_dep)) -> ExportOut:
    authorize(role, "export:store")
    filters = make_filters(body.actor_id, body.action, body.resource_type, body.outcome,
                           body.occurred_from, body.occurred_to)
    result = store_export(log, _state["sink"], tenant_id=tenant, actor_id=role or "unknown", filters=filters,
                          max_rows=settings.max_export_rows, retention_days=settings.export_retention_days)
    return ExportOut(**result)
