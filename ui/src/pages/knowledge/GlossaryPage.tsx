import { useMemo, useState } from 'react';
import { Card, PageHeader } from '../../components/ui';
import { GLOSSARY } from '../../content/glossary';

/** Term glossary. Each entry shows the definition and the file and symbol where it appears in the code. */
export function GlossaryPage() {
  const [query, setQuery] = useState('');
  const terms = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return GLOSSARY;
    return GLOSSARY.filter((t) => `${t.term} ${t.definition} ${t.location}`.toLowerCase().includes(q));
  }, [query]);

  return (
    <>
      <PageHeader title="Term glossary" subtitle={`${GLOSSARY.length} terms from the audit-log domain, each with its location in the code.`} />
      <div className="search-box">
        <label htmlFor="glossary-search" className="sr-only">Search terms</label>
        <input id="glossary-search" type="search" placeholder="Search terms, definitions or files" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <p className="small muted" role="status">{terms.length} shown</p>
      <div className="grid grid-2 glossary-grid">
        {terms.map((item, index) => (
          <Card key={item.term} className="glossary-card" delay={Math.min(index, 8) * 40} title={item.term}>
            <p>{item.definition}</p>
            <p className="small"><span className="muted">Where: </span><code>{item.location}</code></p>
          </Card>
        ))}
      </div>
    </>
  );
}
