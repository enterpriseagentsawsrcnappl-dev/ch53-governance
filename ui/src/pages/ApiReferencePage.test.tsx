import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ApiReferencePage } from './ApiReferencePage';
import { mockFetch } from '../test/mockFetch';
import { OPENAPI } from '../test/fixtures';

describe('ApiReferencePage', () => {
  it('renders every operation from /openapi.json, links Swagger, and shows no edit or delete route', async () => {
    mockFetch({ '/openapi.json': { json: OPENAPI } });
    render(<MemoryRouter><ApiReferencePage /></MemoryRouter>);

    const list = await screen.findByRole('list', { name: 'API operations' });
    const cards = within(list).getAllByRole('listitem');
    const operations = Object.entries(OPENAPI.paths).flatMap(([path, item]) => Object.keys(item).map((m) => `${m.toUpperCase()} ${path}`));
    expect(cards).toHaveLength(operations.length);
    for (const op of operations) {
      const [method, path] = op.split(' ');
      expect(list.textContent).toContain(method);
      expect(list.textContent).toContain(path);
    }
    expect(screen.getByRole('link', { name: 'Open Swagger UI' }).getAttribute('href')).toBe('/docs');
    expect(screen.queryByText(/^(PUT|PATCH|DELETE)$/)).toBeNull();
  });

  it('shows the error envelope message when the document cannot be loaded', async () => {
    mockFetch({ '/openapi.json': { status: 500, json: { code: 'http_error', message: 'boom' } } });
    render(<MemoryRouter><ApiReferencePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('boom'));
  });
});
