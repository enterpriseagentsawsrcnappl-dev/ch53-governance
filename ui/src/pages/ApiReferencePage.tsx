import { apiGet } from '../api/client';
import type { OpenApiDoc } from '../api/types';
import { ErrorBox, PageHeader, Skeleton, StatusPill, Card } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { listOperations } from '../lib/openapi';

/** Renders every operation of the live /openapi.json. Swagger UI is linked for try-it-out. */
export function ApiReferencePage() {
  const spec = useAsync<OpenApiDoc>(() => apiGet<OpenApiDoc>('/openapi.json'), []);
  const rows = spec.data ? listOperations(spec.data) : [];

  return (
    <>
      <PageHeader
        eyebrow="Developer"
        title="API reference"
        subtitle="Generated from /openapi.json. Every operation is listed with its tags, request model and response model."
        actions={
          <a className="btn btn-primary btn-sm" href="/docs" target="_blank" rel="noreferrer">Open Swagger UI</a>
        }
      />
      <ErrorBox error={spec.error} />
      {spec.loading && spec.data === null && <Skeleton lines={5} />}

      {spec.data && (
        <>
          <div className="grid grid-3 api-summary">
            <Card className="kpi" delay={0}>
              <div className="kpi-label">Operations</div>
              <div className="kpi-value">{rows.length}</div>
              <div className="kpi-hint">from {spec.data.info.title}</div>
            </Card>
            <Card className="kpi" delay={60}>
              <div className="kpi-label">Version</div>
              <div className="kpi-value">{spec.data.info.version}</div>
              <div className="kpi-hint">OpenAPI document</div>
            </Card>
            <Card className="kpi" delay={120}>
              <div className="kpi-label">Writes exposed</div>
              <div className="kpi-value">{rows.filter((r) => r.method !== 'GET').length}</div>
              <div className="kpi-hint">POST only. No PUT, PATCH or DELETE.</div>
            </Card>
          </div>

          <ul className="ref-list" aria-label="API operations">
            {rows.map((row, index) => (
              <li key={`${row.method} ${row.path}`} className="ref-card" data-index={index}>
                <div className="ref-head">
                  <span className={`method method-${row.method.toLowerCase()}`}>{row.method}</span>
                  <code className="ref-path">{row.path}</code>
                  <span className="ref-summary">{row.summary}</span>
                </div>
                <div className="ref-meta">
                  <span className="small muted">Tags:</span>
                  {row.tags.map((tag) => <StatusPill key={tag} status="neutral" label={tag} />)}
                </div>
                <dl className="ref-models">
                  <div><dt>Request model</dt><dd><code>{row.requestModel ?? 'none (query or headers)'}</code></dd></div>
                  <div>
                    <dt>Response</dt>
                    <dd><code>{row.responseModel ?? row.responseType ?? 'none'}</code></dd>
                  </div>
                  <div><dt>Status codes</dt><dd><code>{row.statuses.join(', ')}</code></dd></div>
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
