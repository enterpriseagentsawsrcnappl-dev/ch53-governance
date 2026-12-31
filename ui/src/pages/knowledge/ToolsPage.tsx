import { Card, PageHeader } from '../../components/ui';
import { TOOLS } from '../../content/tools';

/** Every tool, library or image the project uses, with its version and role. */
export function ToolsPage() {
  return (
    <>
      <PageHeader title="Tools & Frameworks" subtitle={`${TOOLS.length} tools, libraries and images, from pyproject.toml, package.json, the lock file and the Dockerfiles.`} />
      <div className="grid grid-3 tool-grid">
        {TOOLS.map((tool, index) => (
          <Card key={tool.name} className="tool-card" delay={Math.min(index, 9) * 35}>
            <div className="tool-head">
              <h3>{tool.name}</h3>
              <span className="pill pill-info">{tool.kind}</span>
            </div>
            <p className="mono small">{tool.version}</p>
            <p>{tool.role}</p>
            <p className="small muted">Used in: <code>{tool.where}</code></p>
          </Card>
        ))}
      </div>
    </>
  );
}
