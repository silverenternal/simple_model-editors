// src/views/sidebar/sidebarPanelProvider.ts
//
// Right sidebar WebviewViewProvider with 3 panels:
//   1. Wave Panel (CARD_TIMELINE) — summary cards + wave array
//   2. Todo Panel (KANBAN) — 3 columns: Pending, In Progress, Done
//   3. AI Panel (STRUCTURED_ASSISTANT) — Next Actions, Blockers, Optimizations
//
// All output is structured JSON. No prose, no emojis.

import * as vscode from 'vscode';
import * as fs from 'fs';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import { readJsonSafe } from '../../util/json';
import type { DevQueue, Todo } from '../../types/lifecycle';
import type {
    WaveTimelineV2,
    InsightPanel,
    ProjectState,
} from '../../types/uiContract';
import { StructuredResponseBuilder } from '../../services/structuredResponseBuilder';
import { CompanionQueryEngine } from '../companion/companionQueryEngine';

// ─── Sidebar state types ──────────────────────────────────────────────

interface WaveSummaryCard {
    label: string;
    value: string;
}

interface WaveItem {
    id: string;
    index: number;
    status: 'locked' | 'active' | 'done';
    progress: number;  // 0-1
    estimated_minutes: number;
    unlocks: string[];
}

interface WavePanelState {
    type: 'CARD_TIMELINE';
    header: { title: string; subtitle: string };
    summary_cards: WaveSummaryCard[];
    waves: WaveItem[];
}

interface TodoCard {
    id: string;
    title: string;
    priority: 'low' | 'medium' | 'high';
    module: string;
    component: string;
    blocks: string[];
}

interface TodoPanelState {
    type: 'KANBAN';
    columns: {
        name: string;
        items: TodoCard[];
    }[];
}

interface AiPanelState {
    type: 'STRUCTURED_ASSISTANT';
    sections: {
        title: string;
        items: string[];
    }[];
}

interface SidebarState {
    wave_panel: WavePanelState;
    todo_panel: TodoPanelState;
    ai_panel: AiPanelState;
    celebration?: { wave: number; done: number };
}

// ─── Provider ─────────────────────────────────────────────────────────

export class SidebarPanelProvider implements vscode.WebviewViewProvider, vscode.Disposable {
    public static readonly viewType = 'simple_model.sidebar';
    private view?: vscode.WebviewView;
    private disposables: vscode.Disposable[] = [];
    private queryEngine?: CompanionQueryEngine;

    constructor(
        private readonly cli: BootstrapCli,
        private readonly paths: ResolvedPaths,
        private readonly responseBuilder: StructuredResponseBuilder,
        private readonly logger: Logger,
    ) {
        this.queryEngine = new CompanionQueryEngine(cli, paths, logger);
    }

    dispose(): void {
        for (const d of this.disposables) d.dispose();
    }

    resolveWebviewView(
        webviewView: vscode.WebviewView,
        _context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken,
    ): void {
        this.view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [vscode.Uri.file(this.paths.workspaceRoot)],
        };

        webviewView.webview.html = this.getHtml(webviewView.webview);

        // Handle messages from WebView
        webviewView.webview.onDidReceiveMessage(
            async (msg: unknown) => {
                if (!msg || typeof msg !== 'object') return;
                const m = msg as { type?: string; query?: string };

                if (m.type === 'query' && m.query && this.queryEngine) {
                    const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
                    if (queue) {
                        const state = this.responseBuilder.buildProjectState(queue);
                        const result = this.queryEngine.processQuery(m.query, queue, state);
                        this.view?.webview.postMessage({
                            type: 'aiResponse',
                            result: result.panel,
                            kind: result.kind,
                        });
                    }
                }
            },
            undefined,
            this.disposables,
        );

        // Initial data push
        this.pushState();
    }

    /** Called by extension when files change */
    update(): void {
        this.pushState();
    }

    /** Show celebration for a completed wave */
    celebrateWave(wave: number, done: number): void {
        if (!this.view) return;
        this.view.webview.postMessage({
            type: 'celebration',
            payload: { wave, done },
        });
    }

    private pushState(): void {
        if (!this.view) return;

        const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
        const state = this.buildSidebarState(queue);

        this.view.webview.postMessage({ type: 'stateUpdate', state });
    }

    private buildSidebarState(queue: DevQueue | null): SidebarState {
        return {
            wave_panel: this.buildWavePanel(queue),
            todo_panel: this.buildTodoPanel(queue),
            ai_panel: this.buildAiPanel(queue),
        };
    }

    private buildWavePanel(queue: DevQueue | null): WavePanelState {
        if (!queue) {
            return {
                type: 'CARD_TIMELINE',
                header: { title: 'Wave Progress', subtitle: 'No data' },
                summary_cards: [
                    { label: 'Current Wave', value: '-' },
                    { label: 'Completion', value: '0%' },
                    { label: 'Remaining Tasks', value: '0' },
                ],
                waves: [],
            };
        }

        const state = this.responseBuilder.buildProjectState(queue);
        const timeline = this.responseBuilder.buildWaveTimeline(queue);
        const total = state.metrics.done + state.metrics.in_progress + state.metrics.pending;
        const pct = total > 0 ? Math.round((state.metrics.done / total) * 100) : 0;
        const remaining = state.metrics.in_progress + state.metrics.pending;

        const waves: WaveItem[] = timeline.waves.map(w => ({
            id: w.wave_id,
            index: w.index,
            status: w.status,
            progress: w.progress_ratio,
            estimated_minutes: w.estimated_minutes,
            unlocks: w.unlock_dependencies,
        }));

        return {
            type: 'CARD_TIMELINE',
            header: { title: 'Wave Progress', subtitle: `Wave ${state.wave.current}/${state.wave.total}` },
            summary_cards: [
                { label: 'Current Wave', value: `${state.wave.current}` },
                { label: 'Completion', value: `${pct}%` },
                { label: 'Remaining Tasks', value: `${remaining}` },
            ],
            waves,
        };
    }

    private buildTodoPanel(queue: DevQueue | null): TodoPanelState {
        if (!queue) {
            return {
                type: 'KANBAN',
                columns: [
                    { name: 'Pending', items: [] },
                    { name: 'In Progress', items: [] },
                    { name: 'Done', items: [] },
                ],
            };
        }

        const pending: TodoCard[] = [];
        const inProgress: TodoCard[] = [];
        const done: TodoCard[] = [];

        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                const card: TodoCard = {
                    id: todo.id,
                    title: todo.task,
                    priority: (todo.priority ?? 'medium') as TodoCard['priority'],
                    module: todo.module ?? '',
                    component: todo.component ?? '',
                    blocks: todo.blocks ?? [],
                };

                if (todo.status === 'done') done.push(card);
                else if (todo.status === 'in_progress') inProgress.push(card);
                else pending.push(card);
            }
        }

        return {
            type: 'KANBAN',
            columns: [
                { name: 'Pending', items: pending },
                { name: 'In Progress', items: inProgress },
                { name: 'Done', items: done },
            ],
        };
    }

    private buildAiPanel(queue: DevQueue | null): AiPanelState {
        if (!queue) {
            return {
                type: 'STRUCTURED_ASSISTANT',
                sections: [
                    { title: 'Next Actions', items: [] },
                    { title: 'Blockers', items: [] },
                    { title: 'Optimization Suggestions', items: [] },
                ],
            };
        }

        const state = this.responseBuilder.buildProjectState(queue);
        const sections: AiPanelState['sections'] = [];

        // Next Actions
        const nextActions: string[] = [];
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.status === 'pending' && !this.isBlocked(todo, queue)) {
                    nextActions.push(`${todo.id} | ${todo.priority ?? 'medium'} | ${todo.module ?? ''}/${todo.component ?? ''}`);
                    if (nextActions.length >= 5) break;
                }
            }
            if (nextActions.length >= 5) break;
        }
        sections.push({ title: 'Next Actions', items: nextActions });

        // Blockers
        const blockers: string[] = [];
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.status === 'pending' && this.isBlocked(todo, queue)) {
                    const blockersList = this.getBlockers(todo, queue);
                    blockers.push(`${todo.id} blocked_by:${blockersList.join(',')}`);
                    if (blockers.length >= 5) break;
                }
            }
            if (blockers.length >= 5) break;
        }
        sections.push({ title: 'Blockers', items: blockers });

        // Optimization Suggestions
        const optimizations: string[] = [];
        const inProgressCount = state.metrics.in_progress;
        if (inProgressCount > 3) {
            optimizations.push(`high_parallelism:${inProgressCount} tasks in progress simultaneously`);
        }
        const highPriorityPending = queue.waves.flatMap(w => w.todos).filter(t => t.status === 'pending' && t.priority === 'high');
        if (highPriorityPending.length > 0) {
            optimizations.push(`high_priority_pending:${highPriorityPending.length} high priority tasks waiting`);
        }
        if (state.wave.current > 1) {
            const currentWave = queue.waves.find(w => w.wave === state.wave.current);
            if (currentWave) {
                const waveDone = currentWave.todos.filter(t => t.status === 'done').length;
                const waveTotal = currentWave.todos.length;
                if (waveTotal > 0) {
                    optimizations.push(`wave_${state.wave.current}_progress:${waveDone}/${waveTotal} done`);
                }
            }
        }
        sections.push({ title: 'Optimization Suggestions', items: optimizations });

        return { type: 'STRUCTURED_ASSISTANT', sections };
    }

    private isBlocked(todo: Todo, queue: DevQueue): boolean {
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

    private getHtml(webview: vscode.Webview): string {
        const cspSource = webview.cspSource;

        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' ${cspSource}; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline';">
    <title>simple_model Dashboard</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: var(--vscode-sideBar-background, #1e1e1e);
            color: var(--vscode-sideBar-foreground, #d4d4d4);
            font-size: 12px;
            overflow-x: hidden;
        }
        .panel {
            border-bottom: 1px solid var(--vscode-sideBar-border, #3c3c3c);
            padding: 8px;
        }
        .panel-header {
            font-size: 11px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: var(--vscode-sideBarSectionHeader-foreground, #d4d4d4);
            margin-bottom: 8px;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .panel-header .subtitle {
            font-weight: 400;
            text-transform: none;
            color: var(--vscode-descriptionForeground, #858585);
            font-size: 10px;
        }

        /* ── Wave Panel ── */
        .summary-cards {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 4px;
            margin-bottom: 8px;
        }
        .summary-card {
            background: var(--vscode-editor-background, #252526);
            border: 1px solid var(--vscode-widget-border, #3c3c3c);
            border-radius: 4px;
            padding: 6px 8px;
            text-align: center;
        }
        .summary-card .value {
            font-size: 16px;
            font-weight: bold;
            color: var(--vscode-charts-blue, #569cd6);
        }
        .summary-card .label {
            font-size: 9px;
            color: var(--vscode-descriptionForeground, #858585);
            margin-top: 2px;
        }
        .wave-item {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 4px 0;
            border-bottom: 1px solid var(--vscode-widget-border, #2a2a2a);
        }
        .wave-item:last-child { border-bottom: none; }
        .wave-status {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            flex-shrink: 0;
        }
        .wave-status.locked { background: #555; }
        .wave-status.active { background: #d7ba7d; }
        .wave-status.done { background: #4ec9b0; }
        .wave-info { flex: 1; min-width: 0; }
        .wave-label { font-size: 11px; font-weight: 500; }
        .wave-meta { font-size: 10px; color: #858585; }
        .progress-bar {
            width: 40px;
            height: 4px;
            background: #333;
            border-radius: 2px;
            overflow: hidden;
            flex-shrink: 0;
        }
        .progress-fill {
            height: 100%;
            background: #4ec9b0;
            border-radius: 2px;
            transition: width 0.3s;
        }

        /* ── Todo Panel (Kanban) ── */
        .kanban {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 4px;
        }
        .kanban-column {
            min-width: 0;
        }
        .kanban-column-header {
            font-size: 10px;
            font-weight: 600;
            padding: 4px 6px;
            background: var(--vscode-editor-background, #252526);
            border-radius: 3px;
            margin-bottom: 4px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .kanban-count {
            font-size: 9px;
            color: #858585;
            background: #333;
            padding: 1px 5px;
            border-radius: 8px;
        }
        .kanban-card {
            background: var(--vscode-editor-background, #252526);
            border: 1px solid var(--vscode-widget-border, #3c3c3c);
            border-radius: 3px;
            padding: 4px 6px;
            margin-bottom: 3px;
            font-size: 10px;
            cursor: pointer;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .kanban-card:hover {
            border-color: var(--vscode-focusBorder, #007acc);
        }
        .kanban-card .card-id {
            font-weight: 600;
            color: var(--vscode-charts-blue, #569cd6);
            font-family: var(--vscode-editor-font-family, monospace);
            font-size: 9px;
        }
        .kanban-card .card-title {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .priority-high { border-left: 2px solid #f44747; }
        .priority-medium { border-left: 2px solid #d7ba7d; }
        .priority-low { border-left: 2px solid #4ec9b0; }

        /* ── AI Panel ── */
        .ai-section {
            margin-bottom: 8px;
        }
        .ai-section-title {
            font-size: 10px;
            font-weight: 600;
            color: #d7ba7d;
            margin-bottom: 4px;
        }
        .ai-item {
            font-family: var(--vscode-editor-font-family, monospace);
            font-size: 10px;
            padding: 3px 6px;
            background: var(--vscode-editor-background, #252526);
            border-radius: 3px;
            margin-bottom: 2px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .ai-item::before {
            content: '\\25B8';
            margin-right: 4px;
            color: #555;
        }
        .ai-query-area {
            display: flex;
            gap: 4px;
            margin-top: 8px;
        }
        .ai-query-input {
            flex: 1;
            background: var(--vscode-input-background, #3c3c3c);
            border: 1px solid var(--vscode-input-border, #555);
            color: var(--vscode-input-foreground, #d4d4d4);
            padding: 4px 8px;
            border-radius: 3px;
            font-size: 11px;
            font-family: var(--vscode-editor-font-family, monospace);
        }
        .ai-query-input:focus { outline: 1px solid var(--vscode-focusBorder, #007acc); }
        .ai-query-btn {
            background: var(--vscode-button-background, #007acc);
            color: var(--vscode-button-foreground, white);
            border: none;
            padding: 4px 10px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 11px;
        }
        .ai-query-btn:hover { background: var(--vscode-button-hoverBackground, #005f9e); }
        .ai-query-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        /* ── Celebration ── */
        .celebration-banner {
            background: linear-gradient(135deg, #4ec9b030, #4ec9b010);
            border: 1px solid #4ec9b0;
            border-radius: 4px;
            padding: 8px;
            margin-bottom: 8px;
            text-align: center;
            animation: fadeIn 0.5s ease-out;
        }
        .celebration-banner .wave-num {
            font-size: 18px;
            font-weight: bold;
            color: #4ec9b0;
        }
        .celebration-banner .complete-text {
            font-size: 11px;
            color: #858585;
        }
        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(-10px); }
            to { opacity: 1; transform: translateY(0); }
        }

        /* ── Scrollbar ── */
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #444; border-radius: 3px; }
        ::-webkit-scrollbar-thumb:hover { background: #555; }
    </style>
</head>
<body>
    <div id="celebration-container"></div>
    <div id="wave-panel" class="panel"></div>
    <div id="todo-panel" class="panel"></div>
    <div id="ai-panel" class="panel"></div>

    <script>
        const vscode = acquireVsCodeApi();

        function renderWavePanel(wp) {
            const el = document.getElementById('wave-panel');
            if (!wp) return;

            let html = '<div class="panel-header">' + wp.header.title +
                ' <span class="subtitle">' + wp.header.subtitle + '</span></div>';

            html += '<div class="summary-cards">';
            for (const card of wp.summary_cards) {
                html += '<div class="summary-card"><div class="value">' + card.value +
                    '</div><div class="label">' + card.label + '</div></div>';
            }
            html += '</div>';

            for (const wave of wp.waves) {
                const pct = Math.round(wave.progress * 100);
                const estStr = wave.estimated_minutes > 0 ? '~' + wave.estimated_minutes + 'min' : '';
                html += '<div class="wave-item">' +
                    '<div class="wave-status ' + wave.status + '"></div>' +
                    '<div class="wave-info"><div class="wave-label">Wave ' + wave.index + '</div>' +
                    '<div class="wave-meta">' + wave.status + (estStr ? ' | ' + estStr : '') + '</div></div>' +
                    '<div class="progress-bar"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
                    '</div>';
            }

            el.innerHTML = html;
        }

        function renderTodoPanel(tp) {
            const el = document.getElementById('todo-panel');
            if (!tp) return;

            let html = '<div class="panel-header">Task Board</div><div class="kanban">';

            for (const col of tp.columns) {
                html += '<div class="kanban-column"><div class="kanban-column-header">' +
                    col.name + ' <span class="kanban-count">' + col.items.length + '</span></div>';

                for (const item of col.items) {
                    html += '<div class="kanban-card priority-' + item.priority + '">' +
                        '<div class="card-id">' + item.id + '</div>' +
                        '<div class="card-title" title="' + escapeHtml(item.title) + '">' + escapeHtml(item.title) + '</div>' +
                        '</div>';
                }

                html += '</div>';
            }

            html += '</div>';
            el.innerHTML = html;
        }

        function renderAiPanel(ap) {
            const el = document.getElementById('ai-panel');
            if (!ap) return;

            let html = '<div class="panel-header">AI Architect</div>';

            for (const section of ap.sections) {
                html += '<div class="ai-section"><div class="ai-section-title">' + section.title + '</div>';
                if (section.items.length === 0) {
                    html += '<div class="ai-item" style="color:#555">none</div>';
                } else {
                    for (const item of section.items) {
                        html += '<div class="ai-item">' + escapeHtml(item) + '</div>';
                    }
                }
                html += '</div>';
            }

            html += '<div class="ai-query-area">' +
                '<input class="ai-query-input" id="ai-query" placeholder="query project..." />' +
                '<button class="ai-query-btn" id="ai-send" onclick="sendQuery()">Ask</button>' +
                '</div>';

            el.innerHTML = html;

            // Rebind enter key
            const input = document.getElementById('ai-query');
            if (input) {
                input.addEventListener('keydown', e => {
                    if (e.key === 'Enter') { e.preventDefault(); sendQuery(); }
                });
            }
        }

        function renderCelebration(payload) {
            const el = document.getElementById('celebration-container');
            el.innerHTML = '<div class="celebration-banner">' +
                '<div class="wave-num">Wave ' + payload.wave + '</div>' +
                '<div class="complete-text">COMPLETE: +' + payload.done + ' todos</div>' +
                '</div>';
            setTimeout(() => { el.innerHTML = ''; }, 5000);
        }

        function sendQuery() {
            const input = document.getElementById('ai-query');
            const btn = document.getElementById('ai-send');
            const query = input?.value?.trim();
            if (!query) return;
            btn.disabled = true;
            vscode.postMessage({ type: 'query', query });
        }

        function escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }

        // Handle messages from extension
        window.addEventListener('message', event => {
            const msg = event.data;
            if (msg.type === 'stateUpdate') {
                renderWavePanel(msg.state.wave_panel);
                renderTodoPanel(msg.state.todo_panel);
                renderAiPanel(msg.state.ai_panel);
            } else if (msg.type === 'aiResponse') {
                const btn = document.getElementById('ai-send');
                if (btn) btn.disabled = false;
                // Re-render AI panel with response
                if (msg.result && msg.result.cards) {
                    const ap = {
                        type: 'STRUCTURED_ASSISTANT',
                        sections: msg.result.cards.map(c => ({
                            title: c.title,
                            items: c.items,
                        })),
                    };
                    renderAiPanel(ap);
                }
            } else if (msg.type === 'celebration') {
                renderCelebration(msg.payload);
            }
        });
    </script>
</body>
</html>`;
    }
}
