// Response shapes mirror the Pydantic models in app/main.py (RecordOut, PageOut, VerifyOut, ExportOut).

export type Outcome = 'success' | 'failure' | 'denied';
export type Role = 'auditor' | 'compliance';

export interface AuditRecord {
  tenant_id: string;
  seq: number;
  event_id: string;
  digest: string;
  occurred_at: string;
  actor_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  outcome: string;
  trace_id: string | null;
  event: Record<string, unknown>;
  prev_hash: string;
  hash: string;
}

export interface RecordPage {
  items: AuditRecord[];
  next_cursor: string | null;
}

export interface VerifyResult {
  ok: boolean;
  records_checked: number;
  head_hash: string;
  first_error: { seq?: number; reason: string } | null;
}

export interface HealthLive {
  status: string;
}

export interface HealthReady {
  status: string;
  store: 'postgres' | 'memory';
  exports: 's3-object-lock' | 'memory';
}

export interface ApiErrorBody {
  code: string;
  message: string;
}

export interface Filters {
  actor_id?: string;
  action?: string;
  outcome?: Outcome | '';
}

/** The subset of an OpenAPI 3.1 document the API reference page reads. */
export interface OpenApiDoc {
  info: { title: string; version: string; description?: string };
  paths: Record<string, Record<string, OpenApiOperation>>;
  components?: { schemas?: Record<string, unknown> };
}

export interface OpenApiOperation {
  summary?: string;
  description?: string;
  tags?: string[];
  operationId?: string;
  requestBody?: { content?: Record<string, { schema?: { $ref?: string } }> };
  responses?: Record<string, { description?: string; content?: Record<string, { schema?: { $ref?: string } }> }>;
}
