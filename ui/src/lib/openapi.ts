import type { OpenApiDoc } from '../api/types';

export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;

export interface OperationRow {
  method: string;
  path: string;
  summary: string;
  tags: string[];
  requestModel: string | null;
  responseModel: string | null;
  responseType: string | null;
  statuses: string[];
}

function modelName(ref: string | undefined): string | null {
  if (!ref) return null;
  const parts = ref.split('/');
  return parts[parts.length - 1] ?? null;
}

/**
 * Flattens an OpenAPI document into one row per operation, in path order then method order.
 * Every operation in `paths` appears exactly once.
 */
export function listOperations(doc: OpenApiDoc): OperationRow[] {
  const rows: OperationRow[] = [];
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (!op) continue;
      const requestSchema = op.requestBody?.content?.['application/json']?.schema;
      const success = op.responses?.['200'] ?? op.responses?.['201'];
      const successContent = success?.content ?? {};
      const json = successContent['application/json']?.schema;
      const firstType = Object.keys(successContent)[0] ?? null;
      rows.push({
        method: method.toUpperCase(),
        path,
        summary: op.summary ?? '',
        tags: op.tags ?? [],
        requestModel: modelName(requestSchema?.$ref),
        responseModel: modelName(json?.$ref),
        responseType: firstType,
        statuses: Object.keys(op.responses ?? {}),
      });
    }
  }
  return rows;
}
