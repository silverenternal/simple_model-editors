// src/services/structuredResponseBuilder.ts
//
// Central service that reads struct.json + dev_queue.json and builds
// complete StructuredResponse objects for all UI panels.
// Single source of truth for structured data.

import * as fs from 'fs';
import { readJsonSafe } from '../util/json';
import type { ResolvedPaths } from '../cli/paths';
import type { Logger } from '../util/logger';
import type { DevQueue, Todo, Wave } from '../types/lifecycle';
import type {
    StructuredResponse,
    ProjectState,
    UIState,
    WaveTimelineV2,
    WaveTimelineItem,
    ComponentsGraph,
    GraphNode,
    GraphEdge,
    TodoBoard,
    TodoGroup,
    TodoItem,
    InsightPanel,
    InsightCard,
    InlineDecorations,
    ActionEvent,
    ComponentType,
    ComponentStatus,
    EdgeRelation,
} from '../types/uiContract';

// ─── Struct.json shape ────────────────────────────────────────────────

interface StructComponent {
    name: string;
    description?: string;
    exports?: string[];
    imports?: string[];
    optional?: boolean;
    todos?: Array<{
        id: string;
        task: string;
        priority?: string;
        status?: string;
        blocks?: string[];
        notes?: string;
        ref?: string;
    }>;
}

interface StructModule {
    name: string;
    language?: string;
    description?: string;
    components?: StructComponent[];
}

interface StructData {
    schema_version?: string;
    description?: string;
    modules?: StructModule[];
}

// ─── Builder ──────────────────────────────────────────────────────────

export class StructuredResponseBuilder {
    private structCache: StructData | null = null;
    private queueCache: DevQueue | null = null;
    private structMtime = 0;
    private queueMtime = 0;

    constructor(
        private readonly paths: ResolvedPaths,
        private readonly logger: Logger,
    ) {}

    /** Force reload on next build() call */
    invalidate(): void {
        this.structCache = null;
        this.queueCache = null;
    }

    /** Build complete StructuredResponse */
    build(): StructuredResponse | null {
        this.loadCaches();
        if (!this.structCache || !this.queueCache) {
            return null;
        }

        const state = this.buildProjectState(this.queueCache);
        const ui = this.buildUIState(this.structCache, this.queueCache);
        const actions: ActionEvent[] = [];

        return { state, ui, actions };
    }

    /** Build only the ProjectState */
    buildProjectState(queue?: DevQueue | null): ProjectState {
        const q = queue ?? this.queueCache;
        if (!q) {
            return { wave: { current: 0, total: 0, status: 'complete' }, metrics: { done: 0, in_progress: 0, pending: 0 } };
        }

        let done = 0, inProgress = 0, pending = 0;
        let currentWave = 0;

        for (const wave of q.waves) {
            let waveHasPending = false;
            for (const todo of wave.todos) {
                if (todo.status === 'done') done++;
                else if (todo.status === 'in_progress') { inProgress++; waveHasPending = true; }
                else { pending++; waveHasPending = true; }
            }
            if (waveHasPending && currentWave === 0) {
                currentWave = wave.wave;
            }
        }

        if (currentWave === 0) currentWave = q.waves.length;

        const total = done + inProgress + pending;
        const status = pending === 0 && inProgress === 0 ? 'complete' : 'active';

        return {
            wave: {
                current: currentWave,
                total: q.waves.length,
                status,
            },
            metrics: { done, in_progress: inProgress, pending },
        };
    }

    /** Build only the WaveTimelineV2 */
    buildWaveTimeline(queue?: DevQueue | null): WaveTimelineV2 {
        const q = queue ?? this.queueCache;
        if (!q) {
            return { type: 'WaveTimelineV2', current: { wave_index: 0, progress_ratio: 0, done: 0, total: 0, remaining_minutes: 0 }, waves: [] };
        }

        const state = this.buildProjectState(q);
        const total = state.metrics.done + state.metrics.in_progress + state.metrics.pending;
        const progressRatio = total > 0 ? state.metrics.done / total : 0;

        const waves: WaveTimelineItem[] = q.waves.map((wave, idx) => {
            const waveDone = wave.todos.filter(t => t.status === 'done').length;
            const waveTotal = wave.todos.length;
            const waveProgress = waveTotal > 0 ? waveDone / waveTotal : 0;

            let status: 'locked' | 'active' | 'done';
            if (waveDone === waveTotal) status = 'done';
            else if (idx === state.wave.current - 1) status = 'active';
            else status = 'locked';

            // Compute unlock dependencies (previous wave IDs)
            const unlockDeps: string[] = [];
            if (idx > 0) {
                unlockDeps.push(`wave_${q.waves[idx - 1].wave}`);
            }

            return {
                wave_id: `wave_${wave.wave}`,
                index: wave.wave,
                status,
                progress_ratio: waveProgress,
                unlock_dependencies: unlockDeps,
                estimated_minutes: this.estimateWaveMinutes(wave),
            };
        });

        const currentWaveData = waves.find(w => w.index === state.wave.current);
        const remainingMinutes = waves
            .filter(w => w.status !== 'done')
            .reduce((sum, w) => sum + w.estimated_minutes * (1 - w.progress_ratio), 0);

        return {
            type: 'WaveTimelineV2',
            current: {
                wave_index: state.wave.current,
                progress_ratio: progressRatio,
                done: state.metrics.done,
                total,
                remaining_minutes: Math.round(remainingMinutes),
            },
            waves,
        };
    }

    /** Build only the ComponentsGraph */
    buildComponentsGraph(structData?: StructData | null, queue?: DevQueue | null): ComponentsGraph {
        const s = structData ?? this.structCache;
        const q = queue ?? this.queueCache;
        if (!s) {
            return { type: 'DAG', nodes: [], edges: [] };
        }

        const nodes: GraphNode[] = [];
        const edges: GraphEdge[] = [];
        const todoStatusMap = this.buildTodoStatusMap(q);

        for (const mod of s.modules ?? []) {
            // Add module node
            nodes.push({
                id: mod.name,
                label: mod.name,
                type: this.inferComponentType(mod.name),
                status: this.inferModuleStatus(mod, todoStatusMap),
                has_error: false,
                module: mod.name,
            });

            for (const comp of mod.components ?? []) {
                const compId = `${mod.name}/${comp.name}`;
                const compStatus = this.inferComponentStatus(comp, todoStatusMap);

                nodes.push({
                    id: compId,
                    label: comp.name,
                    type: this.inferComponentType(comp.name),
                    status: compStatus,
                    has_error: false,
                    module: mod.name,
                });

                // Import edges
                for (const imp of comp.imports ?? []) {
                    const targetId = this.findComponentId(s, imp);
                    if (targetId) {
                        edges.push({
                            from: compId,
                            to: targetId,
                            relation: 'import',
                            highlight: false,
                        });
                    }
                }
            }
        }

        // Add blocker edges from todos
        if (q) {
            for (const wave of q.waves) {
                for (const todo of wave.todos) {
                    for (const blockedId of todo.blocks ?? []) {
                        const fromNode = this.findTodoNode(s, todo.id);
                        const toNode = this.findTodoNode(s, blockedId);
                        if (fromNode && toNode) {
                            edges.push({
                                from: fromNode,
                                to: toNode,
                                relation: 'blocks',
                                highlight: todo.status !== 'done',
                            });
                        }
                    }
                }
            }
        }

        return { type: 'DAG', nodes, edges };
    }

    /** Build only the TodoBoard */
    buildTodoBoard(queue?: DevQueue | null): TodoBoard {
        const q = queue ?? this.queueCache;
        if (!q) {
            return { type: 'TodoBoard', groups: [] };
        }

        const groups: TodoGroup[] = q.waves.map(wave => ({
            wave: wave.wave,
            items: wave.todos.map(todo => this.todoToItem(todo)),
        }));

        return { type: 'TodoBoard', groups };
    }

    /** Build UIState (all panels) */
    buildUIState(structData?: StructData | null, queue?: DevQueue | null): UIState {
        const s = structData ?? this.structCache;
        const q = queue ?? this.queueCache;

        return {
            wave_timeline: this.buildWaveTimeline(q),
            components_graph: this.buildComponentsGraph(s, q),
            todo_view: this.buildTodoBoard(q),
            ai_panel: this.buildEmptyInsightPanel(),
        };
    }

    /** Build empty InsightPanel (companion will fill it) */
    buildEmptyInsightPanel(): InsightPanel {
        return { type: 'InsightPanel', cards: [] };
    }

    // ─── Private helpers ──────────────────────────────────────────────

    private loadCaches(): void {
        try {
            if (this.paths.structFile) {
                const stat = fs.statSync(this.paths.structFile);
                if (stat.mtimeMs !== this.structMtime) {
                    this.structCache = readJsonSafe<StructData>(this.paths.structFile);
                    this.structMtime = stat.mtimeMs;
                }
            }
        } catch {
            this.structCache = null;
        }

        try {
            if (this.paths.devQueueFile) {
                const stat = fs.statSync(this.paths.devQueueFile);
                if (stat.mtimeMs !== this.queueMtime) {
                    this.queueCache = readJsonSafe<DevQueue>(this.paths.devQueueFile);
                    this.queueMtime = stat.mtimeMs;
                }
            }
        } catch {
            this.queueCache = null;
        }
    }

    private buildTodoStatusMap(queue?: DevQueue | null): Map<string, string> {
        const map = new Map<string, string>();
        if (!queue) return map;
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                map.set(todo.id, todo.status ?? 'pending');
            }
        }
        return map;
    }

    private todoToItem(todo: Todo): TodoItem {
        return {
            id: todo.id,
            title: todo.task,
            status: (todo.status ?? 'pending') as TodoItem['status'],
            blocks: todo.blocks ?? [],
            progress: todo.status === 'done' ? 1 : todo.status === 'in_progress' ? 0.5 : 0,
            priority: (todo.priority ?? 'medium') as TodoItem['priority'],
            module: todo.module ?? '',
            component: todo.component ?? '',
        };
    }

    private estimateWaveMinutes(wave: Wave): number {
        // Simple heuristic: 5 min per pending, 2 min per in_progress, 0 per done
        let minutes = 0;
        for (const todo of wave.todos) {
            if (todo.status === 'done') continue;
            if (todo.status === 'in_progress') minutes += 2;
            else minutes += 5;
        }
        return minutes;
    }

    private inferComponentType(name: string): ComponentType {
        const lower = name.toLowerCase();
        if (lower.includes('config') || lower.includes('setting')) return 'config';
        if (lower.includes('data') || lower.includes('loader') || lower.includes('parser')) return 'data';
        if (lower.includes('model') || lower.includes('network') || lower.includes('encoder')) return 'model';
        if (lower.includes('process') || lower.includes('transform') || lower.includes('pipeline')) return 'processor';
        if (lower.includes('train') || lower.includes('optim') || lower.includes('scheduler')) return 'trainer';
        if (lower.includes('valid') || lower.includes('check') || lower.includes('verify')) return 'validator';
        return 'model'; // default
    }

    private inferModuleStatus(mod: StructModule, todoStatusMap: Map<string, string>): ComponentStatus {
        let hasInProgress = false;
        let hasPending = false;

        for (const comp of mod.components ?? []) {
            for (const todo of comp.todos ?? []) {
                const status = todoStatusMap.get(todo.id) ?? todo.status ?? 'pending';
                if (status === 'in_progress') hasInProgress = true;
                else if (status !== 'done') hasPending = true;
            }
        }

        if (hasInProgress) return 'in_progress';
        if (hasPending) return 'pending';
        return 'done';
    }

    private inferComponentStatus(comp: StructComponent, todoStatusMap: Map<string, string>): ComponentStatus {
        let hasInProgress = false;
        let hasPending = false;

        for (const todo of comp.todos ?? []) {
            const status = todoStatusMap.get(todo.id) ?? todo.status ?? 'pending';
            if (status === 'in_progress') hasInProgress = true;
            else if (status !== 'done') hasPending = true;
        }

        if (hasInProgress) return 'in_progress';
        if (hasPending) return 'pending';
        return 'done';
    }

    private findComponentId(structData: StructData, name: string): string | undefined {
        for (const mod of structData.modules ?? []) {
            for (const comp of mod.components ?? []) {
                if (comp.name === name) {
                    return `${mod.name}/${comp.name}`;
                }
            }
        }
        return undefined;
    }

    private findTodoNode(structData: StructData, todoId: string): string | undefined {
        for (const mod of structData.modules ?? []) {
            for (const comp of mod.components ?? []) {
                for (const todo of comp.todos ?? []) {
                    if (todo.id === todoId) {
                        return `${mod.name}/${comp.name}`;
                    }
                }
            }
        }
        return undefined;
    }
}
