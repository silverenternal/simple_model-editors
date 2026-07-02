// src/types/uiContract.ts
//
// UI Contract types — strict structured JSON schemas for all panels.
// All output must be machine-parseable. No free text, no markdown, no emojis.
// Reference: simple_model.codex.ts system prompt JSON spec.

// ─── Root Response Format ─────────────────────────────────────────────

export interface StructuredResponse {
    state: ProjectState;
    ui: UIState;
    actions: ActionEvent[];
}

// ─── Project State ────────────────────────────────────────────────────

export interface ProjectState {
    wave: {
        current: number;
        total: number;
        status: 'active' | 'blocked' | 'complete';
    };
    metrics: {
        done: number;
        in_progress: number;
        pending: number;
    };
}

// ─── UI State (all panels) ────────────────────────────────────────────

export interface UIState {
    wave_timeline: WaveTimelineV2;
    components_graph: ComponentsGraph;
    todo_view: TodoBoard;
    ai_panel: InsightPanel;
}

// ─── Wave Timeline V2 ─────────────────────────────────────────────────

export interface WaveTimelineV2 {
    type: 'WaveTimelineV2';
    current: {
        wave_index: number;
        progress_ratio: number;  // 0-1
        done: number;
        total: number;
        remaining_minutes: number;
    };
    waves: WaveTimelineItem[];
}

export interface WaveTimelineItem {
    wave_id: string;
    index: number;
    status: 'locked' | 'active' | 'done';
    progress_ratio: number;  // 0-1
    unlock_dependencies: string[];
    estimated_minutes: number;
}

// ─── Components DAG ───────────────────────────────────────────────────

export type ComponentType = 'config' | 'data' | 'model' | 'processor' | 'trainer' | 'validator';
export type ComponentStatus = 'pending' | 'in_progress' | 'done';
export type EdgeRelation = 'import' | 'depends' | 'blocks';

export interface ComponentsGraph {
    type: 'DAG';
    nodes: GraphNode[];
    edges: GraphEdge[];
}

export interface GraphNode {
    id: string;
    label: string;
    type: ComponentType;
    status: ComponentStatus;
    has_error: boolean;
    module: string;
}

export interface GraphEdge {
    from: string;
    to: string;
    relation: EdgeRelation;
    highlight: boolean;
}

// ─── Todo Board ───────────────────────────────────────────────────────

export type TodoStatus = 'pending' | 'in_progress' | 'done';

export interface TodoBoard {
    type: 'TodoBoard';
    groups: TodoGroup[];
}

export interface TodoGroup {
    wave: number;
    items: TodoItem[];
}

export interface TodoItem {
    id: string;
    title: string;
    status: TodoStatus;
    blocks: string[];
    progress: number;  // 0-1
    priority: 'low' | 'medium' | 'high';
    module: string;
    component: string;
}

// ─── AI Insight Panel (cards, NOT chat) ───────────────────────────────

export type CardKind = 'next_action' | 'dependency' | 'debug' | 'optimization';

export interface InsightPanel {
    type: 'InsightPanel';
    cards: InsightCard[];
}

export interface InsightCard {
    kind: CardKind;
    title: string;
    items: string[];
}

// ─── Inline Decorations ───────────────────────────────────────────────

export interface InlineDecorations {
    type: 'VSCodeDecorations';
    rules: {
        component_status: string;  // maps to node.status
        todo_status: string;       // maps to dev_queue state
        schema_error: boolean;     // must be boolean flag
    };
}

// ─── Action Events ────────────────────────────────────────────────────

export type ActionType = 'wave_update' | 'todo_update' | 'graph_update';

export interface ActionEvent {
    type: ActionType;
    payload: unknown;
}

export interface WaveUpdatePayload {
    wave: number;
    status: 'active' | 'done' | 'locked';
    progress_ratio: number;
}

export interface TodoUpdatePayload {
    todo_id: string;
    old_status: TodoStatus;
    new_status: TodoStatus;
    wave: number;
}

export interface GraphUpdatePayload {
    node_id: string;
    old_status: ComponentStatus;
    new_status: ComponentStatus;
}

// ─── Canvas-specific extensions ───────────────────────────────────────

export interface CanvasData {
    nodes: CanvasNode[];
    edges: CanvasEdge[];
    layout: Record<string, { x: number; y: number }>;
}

export interface CanvasNode extends GraphNode {
    group: string;
    language: string;
    description?: string;
}

export interface CanvasEdge extends GraphEdge {
    conflict?: boolean;
}

// ─── Companion Query Types ────────────────────────────────────────────

export type QueryKind = 'next_action' | 'dependency' | 'unlocks' | 'status' | 'explain' | 'unknown';

export interface CompanionQueryResult {
    kind: QueryKind;
    panel: InsightPanel;
    raw_data?: unknown;  // original structured data for debugging
}
