import { useState, type FormEvent } from 'react';
import { apiGet, fetchExportCsv, filterQuery } from '../api/client';
import type { Filters, Outcome, RecordPage } from '../api/types';
import { useSession } from '../session/SessionContext';
import { useAsync } from '../hooks/useAsync';
import { Card, EmptyState, ErrorBox, Skeleton, StatusPill } from './ui';
import { Icon } from './icons';

export const PAGE_SIZE = 10;

/**
 * Read-only view of the audit log. There are no edit or delete controls: the API has no such routes.
 * Paging is keyset (cursor = last seq shown). Export downloads the same filtered rows as the list.
 */
export function AuditRecordsPanel() {
  const { session } = useSession();
  const [draft, setDraft] = useState<Filters>({ actor_id: '', action: '', outcome: '' });
  const [applied, setApplied] = useState<Filters>({ actor_id: '', action: '', outcome: '' });
  // Stack of cursors. The top entry is the page on screen; null is the newest page.
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const [exportState, setExportState] = useState<{ busy: boolean; message: string | null; error: unknown }>({
    busy: false, message: null, error: null,
  });

  const cursor = cursors[cursors.length - 1];
  const pageNumber = cursors.length;

  const records = useAsync<RecordPage>(
    () => apiGet<RecordPage>(
      '/v1/audit/records',
      session,
      filterQuery(applied, { limit: String(PAGE_SIZE), ...(cursor ? { cursor } : {}) }),
    ),
    [session.tenant, session.role, applied.actor_id, applied.action, applied.outcome, cursor],
  );

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    setApplied({ ...draft });
    setCursors([null]);
  }

  function nextPage() {
    if (records.data?.next_cursor) setCursors((stack) => [...stack, records.data!.next_cursor]);
  }

  function previousPage() {
    setCursors((stack) => (stack.length > 1 ? stack.slice(0, -1) : stack));
  }

  async function downloadCsv() {
    setExportState({ busy: true, message: null, error: null });
    try {
      const csv = await fetchExportCsv(session, applied);
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'audit-export.csv';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setExportState({ busy: false, message: 'Downloaded audit-export.csv. The download is itself recorded.', error: null });
    } catch (error) {
      setExportState({ busy: false, message: null, error });
    }
  }

  const items = records.data?.items ?? [];
  const canExport = session.role === 'compliance';

  return (
    <Card
      title="Audit records"
      className="records-card"
      delay={120}
      aside={<span className="small muted">Newest first · page {pageNumber} · {PAGE_SIZE} per page</span>}
    >
      <form className="filter-bar" onSubmit={applyFilters} aria-label="Filter audit records">
        <label className="field-inline">
          <span>Actor</span>
          <input value={draft.actor_id ?? ''} onChange={(e) => setDraft({ ...draft, actor_id: e.target.value })} placeholder="svc-gateway" />
        </label>
        <label className="field-inline">
          <span>Action</span>
          <input value={draft.action ?? ''} onChange={(e) => setDraft({ ...draft, action: e.target.value })} placeholder="tool.succeeded" />
        </label>
        <label className="field-inline">
          <span>Outcome</span>
          <select value={draft.outcome ?? ''} onChange={(e) => setDraft({ ...draft, outcome: e.target.value as Outcome | '' })}>
            <option value="">any</option>
            <option value="success">success</option>
            <option value="failure">failure</option>
            <option value="denied">denied</option>
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-sm">Apply filters</button>
      </form>

      <div className="export-bar">
        <button type="button" className="btn btn-good btn-sm" onClick={downloadCsv} disabled={!canExport || exportState.busy}>
          <Icon name="download" size={16} /> {exportState.busy ? 'Preparing CSV...' : 'Export CSV'}
        </button>
        <span className="small muted">
          {canExport
            ? 'Exports the rows that match the filters above, with the same query as this list.'
            : 'Export needs the compliance role. Change the role in the top bar.'}
        </span>
        {exportState.message && <span className="pill pill-good" role="status">{exportState.message}</span>}
      </div>
      <ErrorBox error={exportState.error} />
      <ErrorBox error={records.error} />

      {records.loading && records.data === null ? (
        <Skeleton lines={4} />
      ) : items.length === 0 && records.error === null ? (
        <EmptyState title="No records match" text="Clear the filters or check the tenant in the top bar." icon="knowledge" />
      ) : (
        <div className="table-wrap">
          <table className="records-table" aria-label="Audit records">
            <thead>
              <tr>
                <th>Seq</th>
                <th>Time (UTC)</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Resource</th>
                <th>Outcome</th>
                <th>Hash</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, index) => (
                <tr key={row.event_id} className="record-row" style={{ animationDelay: `${index * 40}ms` }}>
                  <td className="mono">{row.seq}</td>
                  <td className="mono small">{row.occurred_at.replace('T', ' ').slice(0, 19)}</td>
                  <td>{row.actor_id ?? '-'}</td>
                  <td className="mono">{row.action}</td>
                  <td>{row.resource_type}{row.resource_id ? `: ${row.resource_id}` : ''}</td>
                  <td><StatusPill status={row.outcome} /></td>
                  <td className="mono small" title={row.hash}>{row.hash.slice(0, 12)}...</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <nav className="pager" aria-label="Pagination">
        <button type="button" className="btn btn-ghost btn-sm" onClick={previousPage} disabled={cursors.length <= 1 || records.loading}>
          Previous page
        </button>
        <span className="small muted">Page {pageNumber} · {items.length} shown</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={nextPage}
          disabled={!records.data?.next_cursor || records.loading}
        >
          Next page
        </button>
      </nav>

      {items.length > 0 && (
        <div className="chain-strip" aria-label="Hash chain: each record stores the hash of the one before it">
          {items.slice(0, 6).map((row, index) => (
            <span key={row.event_id} className="chain-block" style={{ animationDelay: `${index * 90}ms` }}>
              <span className="mono small">#{row.seq}</span>
              <span className="mono small muted">{row.hash.slice(0, 8)}</span>
            </span>
          ))}
          <span className="small muted chain-note">each block stores the previous hash</span>
        </div>
      )}
    </Card>
  );
}
