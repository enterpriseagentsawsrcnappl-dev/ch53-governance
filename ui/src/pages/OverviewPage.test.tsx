import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OverviewPage } from './OverviewPage';
import { SessionProvider } from '../session/SessionContext';
import { mockFetch, type Hit } from '../test/mockFetch';
import { page, record } from '../test/fixtures';

function renderOverview(initialRole: 'auditor' | 'compliance' = 'compliance') {
  return render(
    <MemoryRouter>
      <SessionProvider initialRole={initialRole}>
        <OverviewPage />
      </SessionProvider>
    </MemoryRouter>,
  );
}

const HEALTH = {
  '/health/live': { json: { status: 'ok' } },
  '/health/ready': { json: { status: 'ok', store: 'memory', exports: 'memory' } },
  '/v1/audit/verify': { json: { ok: true, records_checked: 12, head_hash: 'h', first_error: null } },
};

describe('OverviewPage', () => {
  const createObjectURL = vi.fn(() => 'blob:x');
  beforeEach(() => {
    // jsdom has no object URLs; the download path only needs these two functions to exist.
    URL.createObjectURL = createObjectURL as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
    createObjectURL.mockClear();
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the status cards and the record list from the real endpoints', async () => {
    const { hits } = mockFetch({ ...HEALTH, '/v1/audit/records': { json: page([record(3), record(2)], 'cur-2') } });
    renderOverview();
    expect(await screen.findByRole('table', { name: 'Audit records' })).toBeTruthy();
    expect(screen.getAllByText('svc-gateway')).toHaveLength(2);
    expect(screen.getByText('Intact')).toBeTruthy();
    expect(screen.getByText('12 records verified for tenant-demo')).toBeTruthy();
    const listCall = hits.find((h) => h.url.pathname === '/v1/audit/records') as Hit;
    expect(listCall.url.searchParams.get('limit')).toBe('10');
    expect(listCall.headers['x-tenant-id']).toBe('tenant-demo');
    expect(listCall.headers['x-role']).toBe('compliance');
  });

  it('pages forward with the cursor and back to the previous page', async () => {
    const { hits } = mockFetch({
      ...HEALTH,
      '/v1/audit/records': (hit) => ({
        json: hit.url.searchParams.get('cursor') === 'cur-2'
          ? page([record(1)], null)
          : page([record(3), record(2)], 'cur-2'),
      }),
    });
    renderOverview();
    await screen.findByRole('table', { name: 'Audit records' });
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(screen.getByText('Page 2 · 1 shown')).toBeTruthy());
    const second = hits.filter((h) => h.url.pathname === '/v1/audit/records').at(-1) as Hit;
    expect(second.url.searchParams.get('cursor')).toBe('cur-2');
    expect(screen.getByRole('button', { name: 'Next page' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await waitFor(() => expect(screen.getByText('Page 1 · 2 shown')).toBeTruthy());
  });

  it('disables CSV export for the auditor role and explains why', async () => {
    mockFetch({ ...HEALTH, '/v1/audit/records': { json: page([record(1)]) } });
    renderOverview('auditor');
    await screen.findByRole('table', { name: 'Audit records' });
    const button = screen.getByRole('button', { name: /Export CSV/ });
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(/Export needs the compliance role/)).toBeTruthy();
  });

  it('downloads the filtered CSV with the session headers as a compliance user', async () => {
    const csv = 'seq,occurred_at\n1,2026-12-31\n';
    const { hits } = mockFetch({
      ...HEALTH,
      '/v1/audit/records': { json: page([record(1)]) },
      '/v1/audit/export.csv': { text: csv, contentType: 'text/csv' },
    });
    renderOverview();
    await screen.findByRole('table', { name: 'Audit records' });
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(screen.getByText(/Downloaded audit-export.csv/)).toBeTruthy());
    const exportCall = hits.find((h) => h.url.pathname === '/v1/audit/export.csv') as Hit;
    expect(exportCall.headers['x-role']).toBe('compliance');
    expect(exportCall.headers['x-tenant-id']).toBe('tenant-demo');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('offers no edit, update or delete control anywhere on the page', async () => {
    mockFetch({ ...HEALTH, '/v1/audit/records': { json: page([record(1)]) } });
    renderOverview();
    await screen.findByRole('table', { name: 'Audit records' });
    const table = screen.getByRole('table', { name: 'Audit records' });
    expect(within(table).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /edit|update|delete|remove|modify/i })).toBeNull();
    expect(document.querySelectorAll('input[type=checkbox]')).toHaveLength(0);
  });

  it('shows an error box when the record list is refused', async () => {
    mockFetch({ ...HEALTH, '/v1/audit/records': { status: 403, json: { code: 'forbidden', message: 'role writer may not perform records:read' } } });
    renderOverview();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('forbidden'));
  });
});
