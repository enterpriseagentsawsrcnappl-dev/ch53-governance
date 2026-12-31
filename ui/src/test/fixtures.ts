import type { AuditRecord, RecordPage } from '../api/types';
import spec from './fixtures/openapi.json';

/** The real /openapi.json document of this API, copied from app.openapi(). */
export const OPENAPI = spec;

export function record(seq: number, overrides: Partial<AuditRecord> = {}): AuditRecord {
  return {
    tenant_id: 'tenant-demo',
    seq,
    event_id: `evt-${seq}`,
    digest: 'd'.repeat(64),
    occurred_at: `2026-12-31T10:00:${String(seq).padStart(2, '0')}+00:00`,
    actor_id: 'svc-gateway',
    action: 'tool.succeeded',
    resource_type: 'tool',
    resource_id: 'ticket.create',
    outcome: 'success',
    trace_id: null,
    event: { ticket: 'TKT-DEMO-001' },
    prev_hash: 'p'.repeat(64),
    hash: String(seq).padStart(2, '0').repeat(32),
    ...overrides,
  };
}

export function page(items: AuditRecord[], next: string | null = null): RecordPage {
  return { items, next_cursor: next };
}
