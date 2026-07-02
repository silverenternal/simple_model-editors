import { useState, useEffect, useCallback } from 'react';
import type { DashboardState, ExtensionMessage } from './types';
import { postMessage } from './vscode';
import Overview from './components/Overview';
import WaveTimeline from './components/WaveTimeline';
import Kanban from './components/Kanban';
import DependencyGraph from './components/DependencyGraph';
import AIArchitect from './components/AIArchitect';
import styles from './styles/App.module.css';

const EMPTY_STATE: DashboardState = {
  overview: { currentWave: 0, totalWaves: 0, progressPercent: 0, totalDone: 0, totalPending: 0, totalInProgress: 0, health: 'warning' },
  waveTimeline: { waves: [] },
  taskBoard: { pending: [], running: [], completed: [] },
  graph: { nodes: [], edges: [] },
  ai: { nextTasks: [], blockers: [], recommendations: [] },
};

export default function App() {
  const [state, setState] = useState<DashboardState>(EMPTY_STATE);
  const [celebration, setCelebration] = useState<{ wave: number; done: number } | null>(null);

  useEffect(() => {
    const handler = (event: MessageEvent<ExtensionMessage>) => {
      const msg = event.data;
      if (msg.type === 'stateUpdate') {
        setState(msg.state);
      } else if (msg.type === 'celebration') {
        setCelebration({ wave: msg.wave, done: msg.done });
        setTimeout(() => setCelebration(null), 5000);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  const handleClaim = useCallback((id: string) => postMessage({ type: 'claimTodo', id }), []);
  const handleComplete = useCallback((id: string) => postMessage({ type: 'completeTodo', id }), []);
  const handleExplain = useCallback((id: string) => postMessage({ type: 'explainComponent', id }), []);
  const handleOpenCanvas = useCallback(() => postMessage({ type: 'openCanvas' }), []);
  const handleOpenGraph3d = useCallback(() => postMessage({ type: 'openGraph3d' }), []);

  return (
    <div className={styles.app}>
      {celebration && (
        <div className={styles.celebration}>
          <div className={styles.celebrationWave}>Wave {celebration.wave}</div>
          <div className={styles.celebrationText}>COMPLETE: +{celebration.done} todos</div>
        </div>
      )}

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Overview</div>
        <Overview state={state.overview} />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Wave Timeline</div>
        <WaveTimeline waves={state.waveTimeline.waves} />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Task Board</div>
        <Kanban
          pending={state.taskBoard.pending}
          running={state.taskBoard.running}
          completed={state.taskBoard.completed}
          onClaim={handleClaim}
          onComplete={handleComplete}
        />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>Dependency Graph</div>
        <DependencyGraph
          nodes={state.graph.nodes}
          edges={state.graph.edges}
          onNodeClick={handleExplain}
          onOpenCanvas={handleOpenCanvas}
          onOpenGraph3d={handleOpenGraph3d}
        />
      </section>

      <section className={styles.section}>
        <div className={styles.sectionTitle}>AI Architect</div>
        <AIArchitect
          nextTasks={state.ai.nextTasks}
          blockers={state.ai.blockers}
          recommendations={state.ai.recommendations}
          onClaim={handleClaim}
        />
      </section>
    </div>
  );
}
