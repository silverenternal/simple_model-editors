import type { OverviewState } from '../types';
import styles from './Overview.module.css';

interface Props {
  state: OverviewState;
}

export default function Overview({ state }: Props) {
  const circumference = 2 * Math.PI * 22;
  const offset = circumference - (state.progressPercent / 100) * circumference;

  return (
    <div className={styles.container}>
      <div className={styles.ringRow}>
        <div className={styles.ring}>
          <svg viewBox="0 0 50 50" className={styles.ringSvg}>
            <circle className={styles.ringBg} cx="25" cy="25" r="22" />
            <circle
              className={styles.ringFill}
              cx="25"
              cy="25"
              r="22"
              strokeDasharray={circumference}
              strokeDashoffset={offset}
            />
          </svg>
          <div className={styles.ringText}>{state.progressPercent}%</div>
        </div>
        <div className={styles.info}>
          <div className={styles.wave}>
            Wave {state.currentWave} / {state.totalWaves}
          </div>
          <div className={styles.detail}>
            {state.totalDone} done, {state.totalInProgress} running, {state.totalPending} pending
          </div>
          <span className={`${styles.health} ${styles[state.health]}`}>
            {state.health.toUpperCase()}
          </span>
        </div>
      </div>

      <div className={styles.grid}>
        <div className={styles.card}>
          <div className={`${styles.value} ${styles.accent}`}>{state.currentWave}</div>
          <div className={styles.label}>Current Wave</div>
        </div>
        <div className={styles.card}>
          <div className={`${styles.value} ${styles.green}`}>{state.progressPercent}%</div>
          <div className={styles.label}>Completion</div>
        </div>
        <div className={styles.card}>
          <div className={`${styles.value} ${styles.yellow}`}>{state.totalPending}</div>
          <div className={styles.label}>Remaining</div>
        </div>
      </div>
    </div>
  );
}
