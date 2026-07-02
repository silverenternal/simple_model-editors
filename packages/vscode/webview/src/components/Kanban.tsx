import type { TaskItem } from '../types';
import styles from './Kanban.module.css';

interface Props {
  pending: TaskItem[];
  running: TaskItem[];
  completed: TaskItem[];
  onClaim: (id: string) => void;
  onComplete: (id: string) => void;
}

export default function Kanban({ pending, running, completed, onClaim, onComplete }: Props) {
  return (
    <div className={styles.container}>
      <Column
        title="Pending"
        items={pending}
        color="yellow"
        maxItems={8}
        onClick={onClaim}
      />
      <Column
        title="Running"
        items={running}
        color="accent"
        maxItems={8}
        onClick={onComplete}
      />
      <Column
        title="Done"
        items={completed}
        color="green"
        maxItems={8}
      />
    </div>
  );
}

function Column({
  title,
  items,
  color,
  maxItems,
  onClick,
}: {
  title: string;
  items: TaskItem[];
  color: string;
  maxItems: number;
  onClick?: (id: string) => void;
}) {
  const displayed = items.slice(0, maxItems);
  const remaining = items.length - displayed.length;

  return (
    <div className={styles.column}>
      <div className={styles.columnHeader}>
        <span>{title}</span>
        <span className={styles.count}>{items.length}</span>
      </div>
      <div className={styles.cards}>
        {displayed.map((item) => (
          <div
            key={item.id}
            className={`${styles.card} ${styles[item.priority]}`}
            onClick={() => onClick?.(item.id)}
            style={{ cursor: onClick ? 'pointer' : 'default' }}
          >
            <div className={styles.cardId}>{item.id}</div>
            <div className={styles.cardTitle} title={item.title}>
              {item.title}
            </div>
          </div>
        ))}
        {remaining > 0 && (
          <div className={styles.more}>+{remaining} more</div>
        )}
      </div>
    </div>
  );
}
