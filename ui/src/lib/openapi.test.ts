import { describe, expect, it } from 'vitest';
import { OPENAPI } from '../test/fixtures';
import { listOperations } from './openapi';

describe('listOperations', () => {
  const rows = listOperations(OPENAPI as never);

  it('renders every operation of the real document exactly once', () => {
    const expected = Object.entries(OPENAPI.paths).flatMap(([path, item]) =>
      Object.keys(item).map((m) => `${m.toUpperCase()} ${path}`),
    );
    expect(rows.map((r) => `${r.method} ${r.path}`).sort()).toEqual(expected.sort());
  });

  it('reports every API route that serves data (no route is dropped)', () => {
    const paths = new Set(rows.map((r) => r.path));
    for (const path of Object.keys(OPENAPI.paths)) expect(paths.has(path)).toBe(true);
  });

  it('publishes no PUT, PATCH or DELETE operation', () => {
    expect(rows.filter((r) => ['PUT', 'PATCH', 'DELETE'].includes(r.method))).toEqual([]);
  });

  it('names request and response models and tags', () => {
    const create = rows.find((r) => r.method === 'POST' && r.path === '/v1/audit/records');
    expect(create).toMatchObject({ requestModel: 'RecordIn', responseModel: 'RecordOut', tags: ['audit records'] });
    const list = rows.find((r) => r.method === 'GET' && r.path === '/v1/audit/records');
    expect(list).toMatchObject({ requestModel: null, responseModel: 'PageOut' });
    const csv = rows.find((r) => r.path === '/v1/audit/export.csv');
    expect(csv?.responseType).toBe('text/csv');
    expect(csv?.responseModel).toBeNull();
  });
});
