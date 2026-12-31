import { vi } from 'vitest';

export interface Hit {
  method: string;
  url: URL;
  headers: Record<string, string>;
}

/** A route answer: a JSON body with a status, or a text body. Function answers receive the request. */
export type Answer = { status?: number; json?: unknown; text?: string; contentType?: string } | ((hit: Hit) => { status?: number; json?: unknown; text?: string; contentType?: string });

/**
 * Stubs global fetch for one test. Routes are matched on the pathname only. Any request
 * without a route fails the test, so the UI cannot call an endpoint the test did not expect.
 * The network is never reached.
 */
export function mockFetch(routes: Record<string, Answer>) {
  const hits: Hit[] = [];
  const stub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const hit: Hit = { method: init?.method ?? 'GET', url, headers };
    hits.push(hit);
    const answer = routes[url.pathname];
    if (answer === undefined) throw new Error(`Unexpected request ${hit.method} ${url.pathname}`);
    const resolved = typeof answer === 'function' ? answer(hit) : answer;
    const status = resolved.status ?? 200;
    if (resolved.text !== undefined) {
      return new Response(resolved.text, { status, headers: { 'Content-Type': resolved.contentType ?? 'text/csv' } });
    }
    return new Response(JSON.stringify(resolved.json ?? {}), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', stub);
  return { hits, stub };
}
