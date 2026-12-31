import { Card, PageHeader, StatusPill } from '../../components/ui';
import { ACCEPTANCE, DEVIATIONS, IMPLEMENTED, PRD_ID, PRD_PATH, PURPOSE } from '../../content/about';
import { NOT_EXERCISED } from '../../content/notExercised';

const STATUS_TONE: Record<string, string> = {
  'Met (offline)': 'good',
  'Partly met': 'warn',
  'Not run': 'neutral',
};

export function AboutPage() {
  const met = ACCEPTANCE.filter((a) => a.status === 'Met (offline)').length;
  return (
    <>
      <PageHeader title="About this Project" subtitle={`${PRD_ID} · Book chapter 53, risk management, compliance and auditability`} />
      <div className="two-col">
        <Card title="Purpose" delay={0}>
          <p>{PURPOSE}</p>
          <p className="small">PRD: <code>{PRD_PATH}</code>, in the PRDs folder beside the project folders</p>
        </Card>
        <Card title="Scope at a glance" delay={60}>
          <div className="kpi-row">
            <div className="kpi"><div className="kpi-label">Acceptance met offline</div><div className="kpi-value">{met} of {ACCEPTANCE.length}</div></div>
            <div className="kpi"><div className="kpi-label">Deviations</div><div className="kpi-value">{DEVIATIONS.length}</div></div>
          </div>
        </Card>
      </div>

      <Card title="What is implemented" delay={120}>
        <ul className="check-list">
          {IMPLEMENTED.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Card>

      <Card title="What is not exercised" delay={180} aside={<span className="small muted">quoted from README.md</span>}>
        <ul className="check-list warn-list">
          {NOT_EXERCISED.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Card>

      <Card title="Deviations from the conventions" delay={240}>
        <ul className="check-list">
          {DEVIATIONS.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </Card>

      <Card title="PRD acceptance criteria" delay={300}>
        <div className="table-wrap">
          <table className="criteria-table" aria-label="Acceptance criteria and status">
            <thead>
              <tr><th>Criterion</th><th>Status</th><th>Evidence</th></tr>
            </thead>
            <tbody>
              {ACCEPTANCE.map((row) => (
                <tr key={row.criterion}>
                  <td>{row.criterion}</td>
                  <td><span className={`pill pill-${STATUS_TONE[row.status] ?? 'neutral'}`} data-status={row.status}><span className="pill-dot" aria-hidden="true" />{row.status}</span></td>
                  <td className="small">{row.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">Status is about this repository. Nothing here claims production readiness.</p>
      </Card>
      <p><StatusPill status="neutral" label="Synthetic data only" /></p>
    </>
  );
}
