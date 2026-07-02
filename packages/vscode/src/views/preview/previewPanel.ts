// src/views/preview/previewPanel.ts
//
// Real-Time Code Preview: edit struct.json, see generated code in a split pane.
// - Language dropdown (Python/Rust/Go/TS)
// - Bidirectional cursor sync with struct.json
// - 500ms debounce live regeneration using --plan mode (no disk write)

import * as vscode from 'vscode';
import * as path from 'path';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import { readJsonSafe } from '../../util/json';

const VIEW_TYPE = 'simple_model.preview';

let currentPanel: vscode.WebviewPanel | undefined;

interface StructData {
    modules?: Array<{
        name: string;
        language?: string;
        components?: Array<{
            name: string;
            language?: string;
            path?: string;
        }>;
    }>;
}

export async function openPreviewPanel(
    panelLogger: Logger,
    cli: BootstrapCli,
    paths: ResolvedPaths,
): Promise<void> {
    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.Two);
        return;
    }

    const structData = readJsonSafe<StructData>(paths.structFile);
    if (!structData) {
        vscode.window.showErrorMessage('simple_model: struct.json not found');
        return;
    }

    const panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'simple_model: Code Preview',
        vscode.ViewColumn.Two,
        {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [vscode.Uri.file(paths.workspaceRoot)],
        },
    );

    currentPanel = panel;
    panel.onDidDispose(() => {
        if (currentPanel === panel) currentPanel = undefined;
    });

    // Initial content
    panel.webview.html = getPreviewHtml(panel.webview, structData, 'typescript', '');

    // Handle messages
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    panel.webview.onDidReceiveMessage(
        async (msg: unknown) => {
            if (!msg || typeof msg !== 'object') return;
            const m = msg as { type?: string; language?: string; component?: string };

            switch (m.type) {
                case 'languageChanged':
                    if (m.language) {
                        await regeneratePreview(panel, cli, paths, m.language, panelLogger);
                    }
                    break;
                case 'componentSelected':
                    if (m.component) {
                        await highlightComponentInStruct(paths.structFile, m.component);
                    }
                    break;
            }
        },
        undefined,
    );

    // Watch struct.json for changes with 500ms debounce
    const watcher = vscode.workspace.onDidChangeTextDocument(e => {
        if (e.document.uri.fsPath === paths.structFile) {
            if (debounceTimer) clearTimeout(debounceTimer);
            debounceTimer = setTimeout(async () => {
                const lang = panel.webview.html.includes('language-python') ? 'python'
                    : panel.webview.html.includes('language-rust') ? 'rust'
                    : panel.webview.html.includes('language-go') ? 'go'
                    : 'typescript';
                await regeneratePreview(panel, cli, paths, lang, panelLogger);
            }, 500);
        }
    });
    panel.onDidDispose(() => watcher.dispose());

    // Wire cursor sync from struct.json editor
    const cursorWatcher = vscode.window.onDidChangeTextEditorSelection(e => {
        if (e.textEditor.document.uri.fsPath === paths.structFile) {
            const line = e.textEditor.selection.active.line;
            const comp = findComponentAtLine(e.textEditor.document.getText(), line);
            if (comp) {
                panel.webview.postMessage({ type: 'highlightComponent', component: comp });
            }
        }
    });
    panel.onDidDispose(() => cursorWatcher.dispose());

    panelLogger.info('preview panel opened');
}

async function regeneratePreview(
    panel: vscode.WebviewPanel,
    cli: BootstrapCli,
    paths: ResolvedPaths,
    language: string,
    logger: Logger,
): Promise<void> {
    // Use --plan mode to get preview without writing to disk
    const result = await cli.run<{ preview?: string }>({
        args: ['--plan', '--lang', language],
        json: true,
    });

    if (result.ok && result.data?.preview) {
        panel.webview.postMessage({
            type: 'updatePreview',
            language,
            code: result.data.preview,
        });
    } else {
        // Fallback: read existing generated file if available
        const structData = readJsonSafe<StructData>(paths.structFile);
        if (structData) {
            panel.webview.html = getPreviewHtml(panel.webview, structData, language, '// Preview not available — run generate first');
        }
    }
}

async function highlightComponentInStruct(structFile: string, componentName: string): Promise<void> {
    try {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(structFile));
        await vscode.window.showTextDocument(doc, { preview: false });
        const text = doc.getText();
        const lines = text.split('\n');
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes(`"name": "${componentName}"`)) {
                const pos = new vscode.Position(i, 0);
                const editor = vscode.window.activeTextEditor;
                if (editor) {
                    editor.selection = new vscode.Selection(pos, pos);
                    editor.revealRange(new vscode.Range(pos, pos));
                }
                return;
            }
        }
    } catch { /* ignore */ }
}

function findComponentAtLine(text: string, line: number): string | undefined {
    const lines = text.split('\n');
    // Search backwards from cursor line for a "name" field
    for (let i = line; i >= Math.max(0, line - 20); i--) {
        const match = /"name"\s*:\s*"([^"]+)"/.exec(lines[i]);
        if (match) return match[1];
    }
    return undefined;
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function getPreviewHtml(
    webview: vscode.Webview,
    structData: StructData,
    language: string,
    initialCode: string,
): string {
    const modules = structData.modules ?? [];
    const components = modules.flatMap(m =>
        (m.components ?? []).map(c => ({
            name: c.name,
            module: m.name,
            language: c.language ?? m.language ?? 'typescript',
        }))
    );

    const cspSource = webview.cspSource;

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' ${cspSource}; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline';">
    <title>Code Preview</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Cascadia Code', 'Fira Code', monospace;
            background: #1e1e1e;
            color: #d4d4d4;
            height: 100vh;
            display: flex;
            flex-direction: column;
        }
        #toolbar {
            background: #252526;
            padding: 8px 12px;
            border-bottom: 1px solid #3c3c3c;
            display: flex;
            align-items: center;
            gap: 12px;
        }
        select {
            background: #3c3c3c;
            color: #d4d4d4;
            border: 1px solid #555;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 12px;
        }
        #component-list {
            background: #252526;
            border-bottom: 1px solid #3c3c3c;
            padding: 4px 12px;
            max-height: 100px;
            overflow-y: auto;
        }
        .comp-chip {
            display: inline-block;
            background: #3c3c3c;
            color: #d4d4d4;
            padding: 2px 8px;
            margin: 2px;
            border-radius: 4px;
            font-size: 11px;
            cursor: pointer;
        }
        .comp-chip:hover { background: #4a4a4a; }
        .comp-chip.active { background: #007acc; }
        #preview {
            flex: 1;
            overflow: auto;
            padding: 16px;
        }
        pre {
            font-size: 13px;
            line-height: 1.5;
            white-space: pre-wrap;
            word-wrap: break-word;
        }
        .line-number {
            color: #858585;
            display: inline-block;
            width: 3em;
            text-align: right;
            margin-right: 1em;
            user-select: none;
        }
        .highlight { background: #264f78; }
    </style>
</head>
<body>
    <div id="toolbar">
        <select id="lang-select">
            <option value="typescript" ${language === 'typescript' ? 'selected' : ''}>TypeScript</option>
            <option value="python" ${language === 'python' ? 'selected' : ''}>Python</option>
            <option value="rust" ${language === 'rust' ? 'selected' : ''}>Rust</option>
            <option value="go" ${language === 'go' ? 'selected' : ''}>Go</option>
        </select>
        <span style="color: #858585; font-size: 11px;">Live preview — 500ms debounce</span>
    </div>
    <div id="component-list">
        ${components.map(c => `<span class="comp-chip" data-comp="${c.name}" data-module="${c.module}">${c.module}/${c.name}</span>`).join('')}
    </div>
    <div id="preview">
        <pre id="code">${escapeHtml(initialCode || '// Select a language to preview generated code')}</pre>
    </div>
    <script>
        const vscode = acquireVsCodeApi();
        const langSelect = document.getElementById('lang-select');
        const codeEl = document.getElementById('code');

        langSelect.addEventListener('change', () => {
            vscode.postMessage({ type: 'languageChanged', language: langSelect.value });
        });

        // Component chip clicks
        document.querySelectorAll('.comp-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                document.querySelectorAll('.comp-chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                vscode.postMessage({ type: 'componentSelected', component: chip.dataset.comp });
            });
        });

        // Handle messages from extension
        window.addEventListener('message', event => {
            const msg = event.data;
            if (msg.type === 'updatePreview') {
                const lines = msg.code.split('\\n');
                codeEl.innerHTML = lines.map((line, i) =>
                    '<span class="line-number">' + (i + 1) + '</span>' + escapeHtml(line)
                ).join('\\n');
            } else if (msg.type === 'highlightComponent') {
                document.querySelectorAll('.comp-chip').forEach(c => {
                    c.classList.toggle('active', c.dataset.comp === msg.component);
                });
            }
        });

        function escapeHtml(text) {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        }
    </script>
</body>
</html>`;
}
