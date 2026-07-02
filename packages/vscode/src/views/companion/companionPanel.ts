// src/views/companion/companionPanel.ts
//
// AI Companion Panel: card-based structured insight panel.
// Renders InsightPanel cards — no chat, no natural language, no emojis.
// All data flows as structured JSON through postMessage.

import * as vscode from 'vscode';
import * as fs from 'fs';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import { readJsonSafe } from '../../util/json';
import type { DevQueue } from '../../types/lifecycle';
import type { InsightPanel, InsightCard, ProjectState } from '../../types/uiContract';
import { StructuredResponseBuilder } from '../../services/structuredResponseBuilder';
import { CompanionQueryEngine } from './companionQueryEngine';

const VIEW_TYPE = 'simple_model.companion';

let currentPanel: vscode.WebviewPanel | undefined;

export async function openCompanionPanel(
    panelLogger: Logger,
    cli: BootstrapCli,
    paths: ResolvedPaths,
    responseBuilder?: StructuredResponseBuilder,
): Promise<void> {
    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.Two);
        return;
    }

    const queue = readJsonSafe<DevQueue>(paths.devQueueFile);
    if (!queue) {
        vscode.window.showWarningMessage('simple_model: dev_queue.json not found — run pre-flight first');
        return;
    }

    const builder = responseBuilder ?? new StructuredResponseBuilder(paths, panelLogger);
    const queryEngine = new CompanionQueryEngine(cli, paths, panelLogger);

    const panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'simple_model: AI Companion',
        vscode.ViewColumn.Two,
        {
            enableScripts: true,
            retainContextWhenHidden: true,
        },
    );

    currentPanel = panel;
    panel.onDidDispose(() => {
        if (currentPanel === panel) currentPanel = undefined;
    });

    // Compute initial state
    const projectState = builder.buildProjectState(queue);
    const initialPanel = builder.buildEmptyInsightPanel();

    panel.webview.html = getCompanionHtml(panel.webview, projectState, initialPanel);

    // Handle messages
    panel.webview.onDidReceiveMessage(
        async (msg: unknown) => {
            if (!msg || typeof msg !== 'object') return;
            const m = msg as { type?: string; query?: string };

            if (m.type === 'query' && m.query) {
                const currentQueue = readJsonSafe<DevQueue>(paths.devQueueFile) ?? queue;
                const currentState = builder.buildProjectState(currentQueue);
                const result = queryEngine.processQuery(m.query, currentQueue, currentState);
                panel.webview.postMessage({
                    type: 'response',
                    query: m.query,
                    result: result.panel,
                    kind: result.kind,
                });
            }
        },
        undefined,
    );

    // Watch dev_queue.json for updates
    const watcher = fs.watch(paths.devQueueFile, () => {
        const updated = readJsonSafe<DevQueue>(paths.devQueueFile);
        if (updated) {
            const newState = builder.buildProjectState(updated);
            panel.webview.postMessage({ type: 'stateUpdate', state: newState });
        }
    });
    panel.onDidDispose(() => watcher.close());

    panelLogger.info('companion panel opened');
}

function getCompanionHtml(
    webview: vscode.Webview,
    state: ProjectState,
    panel: InsightPanel,
): string {
    const cspSource = webview.cspSource;
    const stateJson = JSON.stringify(state);
    const panelJson = JSON.stringify(panel);

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' ${cspSource}; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline';">
    <title>AI Companion</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #1e1e1e;
            color: #d4d4d4;
            height: 100vh;
            display: flex;
            flex-direction: column;
        }
        #status-bar {
            background: #252526;
            padding: 12px 16px;
            border-bottom: 1px solid #3c3c3c;
            display: flex;
            gap: 16px;
            font-size: 12px;
        }
        .stat {
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .stat-value { font-weight: bold; color: #569cd6; }
        .stat-label { color: #858585; }
        #cards {
            flex: 1;
            overflow-y: auto;
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }
        .card {
            background: #252526;
            border: 1px solid #3c3c3c;
            border-radius: 8px;
            padding: 16px;
            border-left: 4px solid #555;
        }
        .card.next_action { border-left-color: #007acc; }
        .card.dependency { border-left-color: #4ec9b0; }
        .card.debug { border-left-color: #d7ba7d; }
        .card.optimization { border-left-color: #c586c0; }
        .card-title {
            font-size: 13px;
            font-weight: 600;
            margin-bottom: 8px;
            color: #d4d4d4;
        }
        .card-items {
            list-style: none;
            padding: 0;
        }
        .card-items li {
            font-size: 12px;
            padding: 4px 0;
            color: #b0b0b0;
            font-family: 'Cascadia Code', 'Fira Code', monospace;
            border-bottom: 1px solid #2a2a2a;
        }
        .card-items li:last-child { border-bottom: none; }
        .card-items li::before {
            content: '\\25B8';
            margin-right: 8px;
            color: #555;
        }
        #input-area {
            background: #252526;
            padding: 12px 16px;
            border-top: 1px solid #3c3c3c;
            display: flex;
            gap: 8px;
        }
        #query-input {
            flex: 1;
            background: #3c3c3c;
            border: 1px solid #555;
            color: #d4d4d4;
            padding: 8px 12px;
            border-radius: 6px;
            font-size: 13px;
            resize: none;
        }
        #query-input:focus { outline: 1px solid #007acc; }
        #send-btn {
            background: #007acc;
            color: white;
            border: none;
            padding: 8px 16px;
            border-radius: 6px;
            cursor: pointer;
            font-size: 13px;
        }
        #send-btn:hover { background: #005f9e; }
        #send-btn:disabled { background: #4a4a4a; cursor: not-allowed; }
        .examples {
            padding: 8px 16px;
            font-size: 11px;
            color: #858585;
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
        }
        .example {
            display: inline-block;
            background: #3c3c3c;
            padding: 4px 8px;
            border-radius: 4px;
            cursor: pointer;
            font-family: 'Cascadia Code', 'Fira Code', monospace;
        }
        .example:hover { background: #4a4a4a; }
        .empty-state {
            text-align: center;
            color: #555;
            padding: 40px;
            font-size: 13px;
        }
        .empty-state .icon { font-size: 32px; margin-bottom: 12px; }
        .kind-badge {
            display: inline-block;
            font-size: 10px;
            padding: 2px 6px;
            border-radius: 3px;
            margin-left: 8px;
            vertical-align: middle;
        }
        .kind-badge.next_action { background: #007acc30; color: #007acc; }
        .kind-badge.dependency { background: #4ec9b030; color: #4ec9b0; }
        .kind-badge.debug { background: #d7ba7d30; color: #d7ba7d; }
        .kind-badge.optimization { background: #c586c030; color: #c586c0; }
    </style>
</head>
<body>
    <div id="status-bar">
        <div class="stat">
            <span class="stat-value" id="wave-current">-</span>
            <span class="stat-label">/ <span id="wave-total">-</span> waves</span>
        </div>
        <div class="stat">
            <span class="stat-value" id="metric-done">-</span>
            <span class="stat-label">done</span>
        </div>
        <div class="stat">
            <span class="stat-value" id="metric-in-progress">-</span>
            <span class="stat-label">in progress</span>
        </div>
        <div class="stat">
            <span class="stat-value" id="metric-pending">-</span>
            <span class="stat-label">pending</span>
        </div>
    </div>
    <div id="cards">
        <div class="empty-state">
            <div class="icon">[ ]</div>
            <div>Query the project to see structured insight cards</div>
        </div>
    </div>
    <div class="examples">
        <span class="example" onclick="useExample('next todo')">next todo</span>
        <span class="example" onclick="useExample('status')">status</span>
        <span class="example" onclick="useExample('explain DataLoader')">explain</span>
        <span class="example" onclick="useExample('dependencies of DataLoader')">dependencies</span>
        <span class="example" onclick="useExample('unlocks of data_loader_1')">unlocks</span>
    </div>
    <div id="input-area">
        <textarea id="query-input" rows="2" placeholder="Query project structure..."></textarea>
        <button id="send-btn" onclick="sendQuery()">Query</button>
    </div>
    <script>
        const vscode = acquireVsCodeApi();
        const cardsEl = document.getElementById('cards');
        const inputEl = document.getElementById('query-input');
        const sendBtn = document.getElementById('send-btn');

        // Initialize with state
        const initialState = ${stateJson};
        updateStatusBar(initialState);

        function useExample(text) {
            inputEl.value = text;
            inputEl.focus();
            sendQuery();
        }

        function sendQuery() {
            const query = inputEl.value.trim();
            if (!query) return;

            sendBtn.disabled = true;
            vscode.postMessage({ type: 'query', query });
        }

        function updateStatusBar(state) {
            if (!state) return;
            document.getElementById('wave-current').textContent = state.wave.current;
            document.getElementById('wave-total').textContent = state.wave.total;
            document.getElementById('metric-done').textContent = state.metrics.done;
            document.getElementById('metric-in-progress').textContent = state.metrics.in_progress;
            document.getElementById('metric-pending').textContent = state.metrics.pending;
        }

        function renderCards(panel) {
            if (!panel || !panel.cards || panel.cards.length === 0) {
                cardsEl.innerHTML = '<div class="empty-state"><div class="icon">[ ]</div><div>No results</div></div>';
                return;
            }

            cardsEl.innerHTML = '';
            for (const card of panel.cards) {
                const cardEl = document.createElement('div');
                cardEl.className = 'card ' + card.kind;

                const titleEl = document.createElement('div');
                titleEl.className = 'card-title';
                titleEl.innerHTML = escapeHtml(card.title) +
                    '<span class="kind-badge ' + card.kind + '">' + card.kind + '</span>';
                cardEl.appendChild(titleEl);

                const itemsEl = document.createElement('ul');
                itemsEl.className = 'card-items';
                for (const item of card.items) {
                    const li = document.createElement('li');
                    li.textContent = item;
                    itemsEl.appendChild(li);
                }
                cardEl.appendChild(itemsEl);

                cardsEl.appendChild(cardEl);
            }
        }

        function escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }

        // Handle messages from extension
        window.addEventListener('message', event => {
            const msg = event.data;
            if (msg.type === 'response') {
                renderCards(msg.result);
                sendBtn.disabled = false;
            } else if (msg.type === 'stateUpdate') {
                updateStatusBar(msg.state);
            }
        });

        // Enter to send
        inputEl.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendQuery();
            }
        });
    </script>
</body>
</html>`;
}
