import { useEffect } from 'react';
import { apiGet } from '../api/client';
import type { HealthLive, HealthReady, VerifyResult } from '../api/types';
import { AuditRecordsPanel } from '../components/AuditRecordsPanel';
import { FlowDiagram } from '../components/FlowDiagram';
import { Icon, type IconName } from '../components/icons';
import { ErrorBox, PageHeader, StatusPill } from '../components/ui';
import { useAsync } from '../hooks/useAsync';
import { useSession } from '../session/SessionContext';

function StatusCard({ icon, label, value, tone, detail, delay }: {
  icon: IconName;
  label: string;
  value: string;
  tone: string;
  detail: string;
  delay: number;
}) {
  return (
    <section className={`kpi card enter kpi-${tone}`} style={{ animationDelay: `${delay}ms` }}>
      <div className="kpi-label">
        <Icon name={icon} size={16} /> {label}
      </div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-hint">{detail}</div>
    </section>
  );
}

export function OverviewPage() {
  const { session } = useSession();
  const live = useAsync<HealthLive>(() => apiGet<HealthLive>('/health/live'), []);
  const ready = useAsync<HealthReady>(() => apiGet<HealthReady>('/health/ready'), []);
  const verify = useAsync<VerifyResult>(() => apiGet<VerifyResult>('/v1/audit/verify', session), [session.tenant, session.role]);

  // Re-check the chain once a minute while the page is open.
  const { reload: reloadChain } = verify;
  useEffect(() => {
    const id = window.setInterval(reloadChain, 60_000);
    return () => window.clearInterval(id);
  }, [reloadChain]);

  const chainOk = verify.data?.ok;

  return (
    <>
      <PageHeader
        eyebrow="ch53 · Risk management, compliance and auditability"
        title="Audit log overview"
        subtitle="Every governed action is written as one record. Records are hash-chained and cannot be edited or deleted through the API."
        actions={<a className="btn btn-ghost btn-sm" href="/docs" target="_blank" rel="noreferrer">Swagger UI</a>}
      />

      <div className="grid grid-4 status-cards">
        <StatusCard
          icon="shield"
          label="API liveness"
          value={live.data ? 'Live' : live.error ? 'Down' : '...'}
          tone={live.data ? 'good' : 'bad'}
          detail="GET /health/live"
          delay={0}
        />
        <StatusCard
          icon="knowledge"
          label="Audit store"
          value={ready.data?.store ?? '...'}
          tone={ready.data?.store === 'postgres' ? 'good' : 'info'}
          detail="GET /health/ready: postgres in compose, memory offline"
          delay={60}
        />
        <StatusCard
          icon="download"
          label="Export storage"
          value={ready.data?.exports ?? '...'}
          tone={ready.data?.exports === 's3-object-lock' ? 'good' : 'info'}
          detail="S3 Object Lock needs AWS; offline exports stay in memory"
          delay={120}
        />
        <StatusCard
          icon="check"
          label="Hash chain"
          value={verify.error ? 'Not checked' : chainOk === undefined ? '...' : chainOk ? 'Intact' : 'Broken'}
          tone={chainOk === false ? 'bad' : chainOk ? 'good' : 'info'}
          detail={verify.data ? `${verify.data.records_checked} records verified for ${session.tenant}` : 'GET /v1/audit/verify (auditor or compliance)'}
          delay={180}
        />
      </div>

      <div className="status-row">
        <StatusPill status={live.error ? 'unavailable' : 'live'} label={live.error ? 'API unreachable' : 'API reachable'} />
        {verify.forbidden && <StatusPill status="denied" label="chain check needs a reader role" />}
        {chainOk === false && verify.data?.first_error && (
          <StatusPill status="failure" label={`seq ${verify.data.first_error.seq ?? '?'}: ${verify.data.first_error.reason}`} />
        )}
      </div>
      <ErrorBox error={verify.error && !verify.forbidden ? verify.error : null} />

      <section className="card enter" style={{ animationDelay: '60ms' }}>
        <div className="card-head"><h2>How a governed action is recorded</h2></div>
        <FlowDiagram />
      </section>
      <section className="card enter" style={{ animationDelay: '140ms' }}>
        <div className="card-head"><h2>Guarantees</h2></div>
        <ul className="guarantee-list">
          <li><Icon name="check" size={16} /> One record per governed action, with a fresh event id</li>
          <li><Icon name="check" size={16} /> Keyset paging on seq: new records never shift older pages</li>
          <li><Icon name="check" size={16} /> Export rows come from the same query as the list</li>
          <li><Icon name="check" size={16} /> No route updates or deletes a record</li>
          <li><Icon name="check" size={16} /> A failed write returns 503, never a success</li>
        </ul>
      </section>

      <AuditRecordsPanel />
    </>
  );
}
