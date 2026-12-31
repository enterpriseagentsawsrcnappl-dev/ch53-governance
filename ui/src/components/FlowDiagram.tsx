import type { CSSProperties } from 'react';

interface Node {
  x: number;
  label: string;
  sub: string;
  width: number;
  tone: 'client' | 'api' | 'data' | 'platform';
}

// Each arrow starts at the right edge of one node and ends at the left edge of the next.
const NODES: Node[] = [
  { x: 10, label: 'Platform components', sub: 'write with role writer', width: 190, tone: 'client' },
  { x: 245, label: 'FastAPI or MCP', sub: 'AuditLog.record()', width: 190, tone: 'api' },
  { x: 480, label: 'audit_events', sub: 'PostgreSQL, no UPDATE or DELETE', width: 190, tone: 'data' },
  { x: 715, label: 'Export sink', sub: 'S3 Object Lock, write-once', width: 155, tone: 'platform' },
];

const CY = 96;
const HEIGHT = 190;

/**
 * Animated flow: a dot travels each arrow in turn (CSS keyframes in governance.css).
 * Animation is disabled under prefers-reduced-motion.
 */
export function FlowDiagram() {
  return (
    <figure className="arch" aria-label="Governed action flows from components through the API into the append-only table and the export sink">
      <svg className="arch-svg" viewBox={`0 0 900 ${HEIGHT}`} role="img">
        {NODES.slice(0, -1).map((node, i) => {
          const next = NODES[i + 1];
          const x1 = node.x + node.width;
          const x2 = next.x;
          const delay = `${i * 0.8}s`;
          return (
            <g key={`arrow-${node.label}`}>
              <line className="flow-line" x1={x1} y1={CY} x2={x2} y2={CY} stroke="var(--accent)" />
              <circle
                className="flow-dot"
                r={5}
                cx={x1}
                cy={CY}
                style={{ '--dx': `${x2 - x1}px`, '--dy': '0px', animationDelay: delay } as CSSProperties}
              />
            </g>
          );
        })}
        {NODES.map((node) => (
          <g key={node.label} className={`arch-node node-${node.tone}`}>
            <rect x={node.x} y={CY - 42} width={node.width} height={84} rx={14} />
            <text className="node-label" x={node.x + node.width / 2} y={CY - 6} textAnchor="middle">{node.label}</text>
            <text className="node-sub" x={node.x + node.width / 2} y={CY + 16} textAnchor="middle">{node.sub}</text>
          </g>
        ))}
        <text className="band-text" x={10} y={HEIGHT - 12}>
          A write is sealed with the previous hash, then stored. A failed write is reported as 503, never as success.
        </text>
      </svg>
      <figcaption className="small">
        Each governed action produces one record. The API has no route that changes or deletes a record, and exports are stored write-once.
      </figcaption>
    </figure>
  );
}
