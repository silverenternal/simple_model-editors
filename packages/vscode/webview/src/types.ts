// Shared types between extension backend and webview frontend

export interface DashboardState {
  overview: OverviewState;
  waveTimeline: WaveTimelineState;
  taskBoard: TaskBoardState;
  graph: GraphState;
  ai: AIState;
}

export interface OverviewState {
  currentWave: number;
  totalWaves: number;
  progressPercent: number;
  totalDone: number;
  totalPending: number;
  totalInProgress: number;
  health: 'healthy' | 'warning' | 'error';
}

export interface WaveTimelineState {
  waves: WaveItem[];
}

export interface WaveItem {
  index: number;
  status: 'locked' | 'active' | 'done';
  progress: number;
  estimatedMinutes: number;
  todoCount: number;
  doneCount: number;
}

export interface TaskBoardState {
  pending: TaskItem[];
  running: TaskItem[];
  completed: TaskItem[];
}

export interface TaskItem {
  id: string;
  title: string;
  priority: 'low' | 'medium' | 'high';
  wave: number;
  module: string;
  component: string;
}

export interface GraphState {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphNode {
  id: string;
  label: string;
  group: string;
  status: 'module' | 'done' | 'in_progress' | 'pending';
  x?: number;
  y?: number;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface AIState {
  nextTasks: AITask[];
  blockers: AIBlocker[];
  recommendations: string[];
}

export interface AITask {
  id: string;
  title: string;
  reason: string;
  priority: string;
}

export interface AIBlocker {
  id: string;
  title: string;
  blockedBy: string[];
}

// Messages from extension to webview
export type ExtensionMessage =
  | { type: 'stateUpdate'; state: DashboardState }
  | { type: 'celebration'; wave: number; done: number };

// Messages from webview to extension
export type WebviewMessage =
  | { type: 'claimTodo'; id: string }
  | { type: 'completeTodo'; id: string }
  | { type: 'resetTodo'; id: string }
  | { type: 'explainComponent'; id: string }
  | { type: 'openCanvas' }
  | { type: 'openGraph3d' }
  | { type: 'refresh' };
