import { useMemo } from 'react';
import type { GraphNode, GraphEdge } from '../types';
import styles from './DependencyGraph.module.css';

interface Props {
  nodes: GraphNode[];
  edges: GraphEdge[];
  onNodeClick: (id: string) => void;
  onOpenCanvas: () => void;
  onOpenGraph3d: () => void;
}

const STATUS_COLORS: Record<string, string> = {
  module: 'var(--accent)',
  done: 'var(--green)',
  in_progress: 'var(--yellow)',
  pending: 'var(--red)',
};

export default function DependencyGraph({ nodes, edges, onNodeClick, onOpenCanvas, onOpenGraph3d }: Props) {
  const layout = useMemo(() => computeLayout(nodes), [nodes]);

  if (nodes.length === 0) {
    return <div className={styles.empty}>No graph data</div>;
  }

  const nodeMap = new Map(layout.map((n) => [n.id, n]));

  return (
    <div className={styles.container}>
      <svg className={styles.svg} viewBox="0 0 300 160">
        {/* Edges */}
        {edges.map((edge, i) => {
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          if (!from || !to) return null;
          return (
            <line
              key={i}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              className={styles.edge}
            />
          );
        })}

        {/* Nodes */}
        {layout.map((node) => (
          <g
            key={node.id}
            className={styles.node}
            transform={`translate(${node.x},${node.y})`}
            onClick={() => onNodeClick(node.id)}
          >
            <circle
              r={node.status === 'module' ? 6 : 4}
              fill={STATUS_COLORS[node.status] || '#555'}
            />
            <text
              dy={-10}
              textAnchor="middle"
              fill="var(--fg)"
              fontSize="7"
              fontFamily="var(--font-mono)"
            >
              {node.label}
            </text>
          </g>
        ))}
      </svg>

      <div className={styles.actions}>
        <button className={styles.btn} onClick={onOpenCanvas}>
          Full Canvas
        </button>
        <button className={styles.btn} onClick={onOpenGraph3d}>
          3D View
        </button>
      </div>
    </div>
  );
}

function computeLayout(nodes: GraphNode[]): Array<GraphNode & { x: number; y: number }> {
  const cols = Math.min(6, nodes.length);
  const spacing = 300 / (cols + 1);
  const rowSpacing = 40;

  return nodes.map((node, i) => ({
    ...node,
    x: spacing * ((i % cols) + 1),
    y: 20 + Math.floor(i / cols) * rowSpacing + (i % 3) * 10,
  }));
}
