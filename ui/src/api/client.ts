import type { ApiErrorBody, Filters, Role } from './types';

/** Thrown for every non-2xx answer. `code` and `message` come from the API's {"code","message"} envelope. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export interface Session {
  tenant: string;
  role: Role;
}

/** In a real deployment the gateway sets these headers. The console sends what the operator selects. */
export function sessionHeaders(session: Session): Record<string, string> {
  return { 'X-Tenant-Id': session.tenant, 'X-Role': session.role };
}

async function toApiError(response: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> = {};
  try {
    body = (await response.json()) as Partial<ApiErrorBody>;
  } catch {
    // Not JSON: keep the generic message below.
  }
  return new ApiError(response.status, body.code ?? 'http_error', body.message ?? `HTTP ${response.status}`);
}

export async function apiGet<T>(path: string, session?: Session, query?: URLSearchParams): Promise<T> {
  const url = query && query.toString() ? `${path}?${query.toString()}` : path;
  const response = await fetch(url, {
    headers: { Accept: 'application/json', ...(session ? sessionHeaders(session) : {}) },
  });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as T;
}

/** Builds the query string for the list and export endpoints. Empty filters are left out. */
export function filterQuery(filters: Filters, extra: Record<string, string> = {}): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.actor_id) params.set('actor_id', filters.actor_id);
  if (filters.action) params.set('action', filters.action);
  if (filters.outcome) params.set('outcome', filters.outcome);
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  return params;
}

/** Fetches the filtered CSV with the session headers and returns it as text, plus the filename. */
export async function fetchExportCsv(session: Session, filters: Filters): Promise<string> {
  const response = await fetch(`/v1/audit/export.csv?${filterQuery(filters).toString()}`, {
    headers: { Accept: 'text/csv', ...sessionHeaders(session) },
  });
  if (!response.ok) throw await toApiError(response);
  return response.text();
}
