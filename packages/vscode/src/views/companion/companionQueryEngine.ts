// src/views/companion/companionQueryEngine.ts
//
// Processes queries about the project and returns structured InsightPanel cards.
// All output is machine-parseable JSON — no natural language, no markdown, no emojis.
//
// Query types map to card kinds:
//   - "next todo"     → next_action cards
//   - "dependencies"  → dependency cards
//   - "unlocks"       → dependency cards
//   - "status"        → optimization cards
//   - "explain"       → debug cards

import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import { readJsonSafe } from '../../util/json';
import type { DevQueue, Todo } from '../../types/lifecycle';
import type {
    InsightPanel,
    InsightCard,
    CompanionQueryResult,
    QueryKind,
    ProjectState,
} from '../../types/uiContract';

// ─── Struct.json shape ────────────────────────────────────────────────

interface StructComponent {
    name: string;
    imports?: string[];
    description?: string;
    exports?: string[];
}

interface StructModule {
    name: string;
    components?: StructComponent[];
}

interface StructData {
    modules?: StructModule[];
}

// ─── Engine ───────────────────────────────────────────────────────────

export class CompanionQueryEngine {
    constructor(
        private readonly cli: BootstrapCli,
        private readonly paths: ResolvedPaths,
        private readonly logger: Logger,
    ) {}

    /** Process a query and return structured result */
    processQuery(query: string, queue: DevQueue, projectState: ProjectState): CompanionQueryResult {
        const q = query.toLowerCase().trim();
        const kind = this.classifyQuery(q);

        switch (kind) {
            case 'next_action':
                return { kind, panel: this.buildNextActionPanel(queue, projectState) };
            case 'dependency':
                return { kind, panel: this.buildDependencyPanel(q) };
            case 'unlocks':
                return { kind, panel: this.buildUnlocksPanel(q, queue) };
            case 'status':
                return { kind, panel: this.buildStatusPanel(queue, projectState) };
            case 'explain':
                return { kind, panel: this.buildExplainPanel(q) };
            default:
                return { kind: 'unknown', panel: this.buildHelpPanel() };
        }
    }

    // ─── Query classification ─────────────────────────────────────────

    private classifyQuery(q: string): QueryKind {
        if (this.matchesAny(q, ['next', 'what should', 'what to do', 'recommend', 'start'])) {
            return 'next_action';
        }
        if (this.matchesAny(q, ['depend', 'import', 'who uses', 'who needs', 'require'])) {
            return 'dependency';
        }
        if (this.matchesAny(q, ['unlock', 'unblock', 'what does', 'enable', 'after'])) {
            return 'unlocks';
        }
        if (this.matchesAny(q, ['status', 'progress', 'how many', 'summary', 'overview'])) {
            return 'status';
        }
        if (this.matchesAny(q, ['explain', 'what is', 'describe', 'tell me about', 'interface'])) {
            return 'explain';
        }
        return 'unknown';
    }

    private matchesAny(text: string, patterns: string[]): boolean {
        return patterns.some(p => text.includes(p));
    }

    // ─── Card builders ────────────────────────────────────────────────

    private buildNextActionPanel(queue: DevQueue, state: ProjectState): InsightPanel {
        const cards: InsightCard[] = [];

        // Card 1: Current wave status
        cards.push({
            kind: 'optimization',
            title: `Wave ${state.wave.current}/${state.wave.total}`,
            items: [
                `done:${state.metrics.done}`,
                `in_progress:${state.metrics.in_progress}`,
                `pending:${state.metrics.pending}`,
            ],
        });

        // Card 2: Recommended next todos (unblocked, high priority first)
        const pending = this.getUnblockedPending(queue);
        if (pending.length > 0) {
            const top3 = pending.slice(0, 3);
            cards.push({
                kind: 'next_action',
                title: 'Ready to Start',
                items: top3.map(t => `${t.id}|${t.priority ?? 'medium'}|${t.module ?? ''}/${t.component ?? ''}`),
            });
        }

        // Card 3: In-progress items
        const inProgress = this.getInProgress(queue);
        if (inProgress.length > 0) {
            cards.push({
                kind: 'next_action',
                title: 'In Progress',
                items: inProgress.map(t => `${t.id}|${t.task}`),
            });
        }

        // Card 4: Blocked items (if any)
        const blocked = this.getBlockedPending(queue);
        if (blocked.length > 0) {
            cards.push({
                kind: 'dependency',
                title: 'Blocked',
                items: blocked.map(t => {
                    const blockers = this.getBlockers(t, queue);
                    return `${t.id}|blocked_by:${blockers.join(',')}`;
                }),
            });
        }

        return { type: 'InsightPanel', cards };
    }

    private buildDependencyPanel(q: string): InsightPanel {
        const component = this.extractComponentName(q, ['depend', 'import', 'who uses', 'who needs', 'require']);
        const cards: InsightCard[] = [];

        if (!component) {
            cards.push({
                kind: 'debug',
                title: 'Query Error',
                items: ['missing_component_name'],
            });
            return { type: 'InsightPanel', cards };
        }

        const structData = readJsonSafe<StructData>(this.paths.structFile);
        if (!structData?.modules) {
            cards.push({
                kind: 'debug',
                title: 'Data Error',
                items: ['struct.json_not_found'],
            });
            return { type: 'InsightPanel', cards };
        }

        // Find the component
        let targetComp: StructComponent | undefined;
        let targetModule = '';

        for (const mod of structData.modules) {
            const comp = mod.components?.find(c => c.name.toLowerCase() === component.toLowerCase());
            if (comp) {
                targetComp = comp;
                targetModule = mod.name;
                break;
            }
        }

        if (!targetComp) {
            cards.push({
                kind: 'debug',
                title: 'Not Found',
                items: [`component:${component}`],
            });
            return { type: 'InsightPanel', cards };
        }

        // Card: What this component depends on
        if (targetComp.imports?.length) {
            cards.push({
                kind: 'dependency',
                title: `${targetModule}/${targetComp.name} Depends On`,
                items: targetComp.imports,
            });
        } else {
            cards.push({
                kind: 'dependency',
                title: `${targetModule}/${targetComp.name} Depends On`,
                items: ['nothing'],
            });
        }

        // Card: What depends on this component
        const dependents: string[] = [];
        for (const mod of structData.modules) {
            for (const comp of mod.components ?? []) {
                if (comp.imports?.some(imp => imp.toLowerCase() === component.toLowerCase())) {
                    dependents.push(`${mod.name}/${comp.name}`);
                }
            }
        }

        if (dependents.length > 0) {
            cards.push({
                kind: 'dependency',
                title: `Depended On By`,
                items: dependents,
            });
        }

        return { type: 'InsightPanel', cards };
    }

    private buildUnlocksPanel(q: string, queue: DevQueue): InsightPanel {
        const todoId = this.extractTodoId(q);
        const cards: InsightCard[] = [];

        if (!todoId) {
            cards.push({
                kind: 'debug',
                title: 'Query Error',
                items: ['missing_todo_id'],
            });
            return { type: 'InsightPanel', cards };
        }

        // Find the todo
        let targetTodo: Todo | undefined;
        for (const wave of queue.waves) {
            targetTodo = wave.todos.find(t => t.id === todoId);
            if (targetTodo) break;
        }

        if (!targetTodo) {
            cards.push({
                kind: 'debug',
                title: 'Not Found',
                items: [`todo:${todoId}`],
            });
            return { type: 'InsightPanel', cards };
        }

        // Card: Todo info
        cards.push({
            kind: 'debug',
            title: `Todo ${todoId}`,
            items: [
                `task:${targetTodo.task}`,
                `status:${targetTodo.status ?? 'pending'}`,
                `priority:${targetTodo.priority ?? 'medium'}`,
            ],
        });

        // Card: What this todo unblocks
        const unblocked: string[] = [];
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.blocks?.includes(todoId)) {
                    unblocked.push(`${todo.id}|${todo.task}`);
                }
            }
        }

        if (unblocked.length > 0) {
            cards.push({
                kind: 'dependency',
                title: 'Unblocks',
                items: unblocked,
            });
        } else {
            cards.push({
                kind: 'dependency',
                title: 'Unblocks',
                items: ['nothing'],
            });
        }

        // Card: What blocks this todo
        const blockers = this.getBlockers(targetTodo, queue);
        if (blockers.length > 0) {
            cards.push({
                kind: 'dependency',
                title: 'Blocked By',
                items: blockers,
            });
        }

        return { type: 'InsightPanel', cards };
    }

    private buildStatusPanel(queue: DevQueue, state: ProjectState): InsightPanel {
        const cards: InsightCard[] = [];

        // Card 1: Project metrics
        const total = state.metrics.done + state.metrics.in_progress + state.metrics.pending;
        const progressRatio = total > 0 ? Math.round((state.metrics.done / total) * 100) : 0;

        cards.push({
            kind: 'optimization',
            title: 'Project Metrics',
            items: [
                `total:${total}`,
                `done:${state.metrics.done}`,
                `in_progress:${state.metrics.in_progress}`,
                `pending:${state.metrics.pending}`,
                `progress:${progressRatio}%`,
            ],
        });

        // Card 2: Per-wave breakdown
        for (const wave of queue.waves) {
            const waveDone = wave.todos.filter(t => t.status === 'done').length;
            const waveTotal = wave.todos.length;
            const waveProgress = waveTotal > 0 ? Math.round((waveDone / waveTotal) * 100) : 0;

            cards.push({
                kind: 'optimization',
                title: `Wave ${wave.wave}`,
                items: [
                    `total:${waveTotal}`,
                    `done:${waveDone}`,
                    `progress:${waveProgress}%`,
                    `max_parallel:${wave.max_parallel ?? waveTotal}`,
                ],
            });
        }

        return { type: 'InsightPanel', cards };
    }

    private buildExplainPanel(q: string): InsightPanel {
        const component = this.extractComponentName(q, ['explain', 'what is', 'describe', 'tell me about', 'interface']);
        const cards: InsightCard[] = [];

        if (!component) {
            cards.push({
                kind: 'debug',
                title: 'Query Error',
                items: ['missing_component_name'],
            });
            return { type: 'InsightPanel', cards };
        }

        const structData = readJsonSafe<StructData>(this.paths.structFile);
        if (!structData?.modules) {
            cards.push({
                kind: 'debug',
                title: 'Data Error',
                items: ['struct.json_not_found'],
            });
            return { type: 'InsightPanel', cards };
        }

        for (const mod of structData.modules) {
            const comp = mod.components?.find(c => c.name.toLowerCase() === component.toLowerCase());
            if (comp) {
                const items: string[] = [];
                if (comp.description) items.push(`description:${comp.description}`);
                if (comp.exports?.length) items.push(`exports:${comp.exports.join(',')}`);
                if (comp.imports?.length) items.push(`imports:${comp.imports.join(',')}`);

                cards.push({
                    kind: 'debug',
                    title: `${mod.name}/${comp.name}`,
                    items,
                });

                return { type: 'InsightPanel', cards };
            }
        }

        cards.push({
            kind: 'debug',
            title: 'Not Found',
            items: [`component:${component}`],
        });

        return { type: 'InsightPanel', cards };
    }

    private buildHelpPanel(): InsightPanel {
        return {
            type: 'InsightPanel',
            cards: [
                {
                    kind: 'next_action',
                    title: 'Available Queries',
                    items: [
                        'next todo|What should I do next?',
                        'dependencies of X|Who depends on X?',
                        'unlocks of X|What does completing X unlock?',
                        'status|Show project status',
                        'explain X|Describe component X',
                    ],
                },
            ],
        };
    }

    // ─── Helpers ──────────────────────────────────────────────────────

    private extractComponentName(text: string, prefixes: string[]): string {
        for (const prefix of prefixes) {
            const idx = text.indexOf(prefix);
            if (idx >= 0) {
                const after = text.substring(idx + prefix.length).trim();
                const match = /^([A-Za-z_][\w]*)/.exec(after);
                if (match) return match[1];
            }
        }
        return '';
    }

    private extractTodoId(text: string): string {
        const match = /([\w]+[-_][\w]+)/.exec(text);
        return match?.[1] ?? '';
    }

    private getUnblockedPending(queue: DevQueue): Todo[] {
        const pending: Todo[] = [];
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.status === 'pending' && !this.isBlocked(todo, queue)) {
                    pending.push(todo);
                }
            }
        }
        // Sort by priority
        const priorityOrder: Record<string, number> = { high: 0, medium: 1, low: 2 };
        return pending.sort((a, b) =>
            (priorityOrder[a.priority ?? 'medium'] ?? 1) - (priorityOrder[b.priority ?? 'medium'] ?? 1)
        );
    }

    private getInProgress(queue: DevQueue): Todo[] {
        const result: Todo[] = [];
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.status === 'in_progress') {
                    result.push(todo);
                }
            }
        }
        return result;
    }

    private getBlockedPending(queue: DevQueue): Todo[] {
        const result: Todo[] = [];
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.status === 'pending' && this.isBlocked(todo, queue)) {
                    result.push(todo);
                }
            }
        }
        return result;
    }

    private isBlocked(todo: Todo, queue: DevQueue): boolean {
        // Check if any todo in `blocks` field of OTHER todos blocks this one
        for (const wave of queue.waves) {
            for (const t of wave.todos) {
                if (t.blocks?.includes(todo.id) && t.status !== 'done') {
                    return true;
                }
            }
        }
        return false;
    }

    private getBlockers(todo: Todo, queue: DevQueue): string[] {
        const blockers: string[] = [];
        for (const wave of queue.waves) {
            for (const t of wave.todos) {
                if (t.blocks?.includes(todo.id) && t.status !== 'done') {
                    blockers.push(t.id);
                }
            }
        }
        return blockers;
    }
}
