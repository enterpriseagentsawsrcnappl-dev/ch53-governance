import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { SessionProvider } from './session/SessionContext';
import { mockFetch } from './test/mockFetch';
import { OPENAPI, page, record } from './test/fixtures';

const ROUTES = {
  '/health/live': { json: { status: 'ok' } },
  '/health/ready': { json: { status: 'ok', store: 'memory', exports: 'memory' } },
  '/v1/audit/verify': { json: { ok: true, records_checked: 2, head_hash: 'h', first_error: null } },
  '/v1/audit/records': { json: page([record(2), record(1)]) },
  '/openapi.json': { json: OPENAPI },
};

function renderAt(route: string) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  );
}

describe('left menu and routing', () => {
  it('lists the menu in order, with Check My Understanding last at the bottom', () => {
    mockFetch(ROUTES);
    renderAt('/');
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    const links = within(nav).getAllByRole('link').map((a) => a.textContent);
    expect(links).toEqual([
      'Overview',
      'API reference',
      'Term glossary',
      'About this Project',
      'Tools & Frameworks',
    ]);
    const footer = document.querySelector('.nav-footer');
    expect(footer?.textContent).toContain('Check My Understanding');
  });

  it.each([
    ['/', 'Audit log overview'],
    ['/api', 'API reference'],
    ['/knowledge/glossary', 'Term glossary'],
    ['/knowledge/about', 'About this Project'],
    ['/knowledge/tools', 'Tools & Frameworks'],
    ['/knowledge/code', 'Code explainer'],
    ['/learn', 'Check My Understanding'],
  ])('renders the page for %s', async (route, heading) => {
    mockFetch(ROUTES);
    renderAt(route);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeTruthy();
  });

  it('sends /knowledge to the glossary and shows the Code explainer as a tab', async () => {
    mockFetch(ROUTES);
    renderAt('/knowledge');
    expect(await screen.findByRole('heading', { level: 1, name: 'Term glossary' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Knowledge Base tabs' }).textContent).toContain('Code explainer');
  });

  it('shows a not-found page for an unknown path', async () => {
    mockFetch(ROUTES);
    renderAt('/nope');
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy());
  });
});
