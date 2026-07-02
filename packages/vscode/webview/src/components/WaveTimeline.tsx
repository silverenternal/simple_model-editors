import type { WaveItem } from '../types';
import styles from './WaveTimeline.module.css';

interface Props {
  waves: WaveItem[];
}

export default function WaveTimeline({ waves }: Props) {
  if (waves.length === 0) {
    return <div className={styles.empty}>No wave data</div>;
  }

  return (
    <div className={styles.container}>
      {waves.map((wave) => {
        const pct = Math.round(wave.progress * 100);
        return (
          <div key={wave.index} className={styles.item}>
            <div className={`${styles.dot} ${styles[wave.status]}`} />
            <div className={styles.content}>
              <div className={styles.header}>
                <span className={styles.label}>Wave {wave.index}</span>
                <span className={styles.badge}>{wave.status}</span>
              </div>
              <div className={styles.barContainer}>
                <div className={styles.bar} style={{ width: `${pct}%` }} />
              </div>
              <div className={styles.meta}>
                {wave.doneCount}/{wave.todoCount} done
                {wave.estimatedMinutes > 0 && ` ~${wave.estimatedMinutes}min`}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
