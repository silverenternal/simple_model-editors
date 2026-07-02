import type { AITask, AIBlocker } from '../types';
import styles from './AIArchitect.module.css';

interface Props {
  nextTasks: AITask[];
  blockers: AIBlocker[];
  recommendations: string[];
  onClaim: (id: string) => void;
}

export default function AIArchitect({ nextTasks, blockers, recommendations, onClaim }: Props) {
  return (
    <div className={styles.container}>
      {recommendations.length > 0 && (
        <div className={styles.subsection}>
          <div className={styles.subsectionTitle}>Recommendations</div>
          {recommendations.map((rec, i) => (
            <div key={i} className={styles.recommendation}>
              {rec}
            </div>
          ))}
        </div>
      )}

      <div className={styles.subsection}>
        <div className={styles.subsectionTitle}>Next Tasks</div>
        {nextTasks.length === 0 ? (
          <div className={styles.empty}>No tasks ready</div>
        ) : (
          nextTasks.slice(0, 5).map((task) => (
            <div
              key={task.id}
              className={styles.item}
              onClick={() => onClaim(task.id)}
            >
              <span className={styles.itemId}>{task.id}</span>
              <span className={styles.itemTitle}>{task.title}</span>
            </div>
          ))
        )}
      </div>

      <div className={styles.subsection}>
        <div className={styles.subsectionTitle}>Blockers</div>
        {blockers.length === 0 ? (
          <div className={styles.empty}>No blockers</div>
        ) : (
          blockers.slice(0, 5).map((b) => (
            <div key={b.id} className={styles.item}>
              <span className={styles.itemId}>{b.id}</span>
              <span className={styles.blockedBy}>
                blocked by: {b.blockedBy.join(', ')}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
