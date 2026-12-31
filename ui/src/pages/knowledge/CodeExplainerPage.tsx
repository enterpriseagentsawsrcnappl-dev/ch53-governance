import { useState } from 'react';
import { Card, PageHeader } from '../../components/ui';
import { CODE_LAYOUT, REQUEST_FLOWS, TEST_MAP } from '../../content/codeExplainer';

/** Layout, request flows and tests, with excerpts copied from the real files. */
export function CodeExplainerPage() {
  const [flow, setFlow] = useState(0);
  const current = REQUEST_FLOWS[flow];
  return (
    <>
      <PageHeader title="Code explainer" subtitle="File by file, with short excerpts copied from the repository, then the request flows." />

      <h2 className="section-title">Layout, file by file</h2>
      <ol className="code-files">
        {CODE_LAYOUT.map((item) => (
          <li key={item.file} className="code-file enter">
            <div className="code-file-head"><code className="file-path">{item.file}</code></div>
            <p>{item.purpose}</p>
            <pre className="code-block"><code>{item.excerpt}</code></pre>
            <p className="small muted">{item.note}</p>
          </li>
        ))}
      </ol>

      <h2 className="section-title">Request flows</h2>
      <div className="tabbar" role="tablist" aria-label="Request flows">
        {REQUEST_FLOWS.map((f, index) => (
          <button
            key={f.name}
            type="button"
            role="tab"
            aria-selected={index === flow}
            className={`tab ${index === flow ? 'tab-active' : ''}`}
            onClick={() => setFlow(index)}
          >
            {f.name}
          </button>
        ))}
      </div>
      <Card title={current.name} className="flow-card" delay={0}>
        <ol className="flow-steps">
          {current.steps.map((s, index) => (
            <li key={s.step} className="flow-step" style={{ animationDelay: `${index * 90}ms` }}>
              <span className="step-index">{index + 1}</span>
              <div><strong>{s.step}</strong><p className="small">{s.detail}</p></div>
            </li>
          ))}
        </ol>
      </Card>

      <h2 className="section-title">Tests</h2>
      <ul className="check-list">
        {TEST_MAP.map((t) => (
          <li key={t.file}><code>{t.file}</code>: {t.covers}</li>
        ))}
      </ul>
    </>
  );
}
