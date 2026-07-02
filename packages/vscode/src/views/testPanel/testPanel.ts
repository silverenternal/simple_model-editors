// src/views/testPanel/testPanel.ts
//
// Auto Test Generation Side Panel:
// - Shows acceptance criteria when a todo is claimed
// - Generates Given/When/Then test stubs
// - Insert-to-file action

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import { readJsonSafe } from '../../util/json';
import type { DevQueue, Todo } from '../../types/lifecycle';

const VIEW_TYPE = 'simple_model.testPanel';

let currentPanel: vscode.WebviewPanel | undefined;

export async function openTestPanel(
    panelLogger: Logger,
    cli: BootstrapCli,
    paths: ResolvedPaths,
    todoId?: string,
): Promise<void> {
    // Find the todo
    let todo: Todo | undefined;
    if (todoId) {
        const queue = readJsonSafe<DevQueue>(paths.devQueueFile);
        if (queue) {
            for (const wave of queue.waves) {
                todo = wave.todos.find(t => t.id === todoId);
                if (todo) break;
            }
        }
    }

    if (!todo) {
        vscode.window.showWarningMessage('simple_model: no todo selected for test generation');
        return;
    }

    // Reveal existing panel
    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.Two);
        currentPanel.webview.postMessage({ type: 'showTodo', todo });
        return;
    }

    // Create panel
    const panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'simple_model: Test Generator',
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

    // Set content
    panel.webview.html = getTestPanelHtml(panel.webview, todo);

    // Handle messages
    panel.webview.onDidReceiveMessage(
        async (msg: unknown) => {
            if (!msg || typeof msg !== 'object') return;
            const m = msg as { type?: string; code?: string; language?: string; component?: string };

            if (m.type === 'insertTest' && m.code && m.component) {
                await insertTestFile(paths, m.component, m.language ?? 'python', m.code, panelLogger);
            }
        },
        undefined,
    );

    panelLogger.info(`test panel opened for todo ${todo.id}`);
}

async function insertTestFile(
    paths: ResolvedPaths,
    component: string,
    language: string,
    code: string,
    logger: Logger,
): Promise<void> {
    const ext = language === 'python' ? '.py' : language === 'rust' ? '.rs' : language === 'go' ? '.go' : '.ts';
    const testDir = path.join(paths.workspaceRoot, 'tests');
    const testFile = path.join(testDir, `test_${component.toLowerCase()}${ext}`);

    try {
        if (!fs.existsSync(testDir)) {
            fs.mkdirSync(testDir, { recursive: true });
        }

        // Append or create
        const existing = fs.existsSync(testFile) ? fs.readFileSync(testFile, 'utf8') : '';
        const newContent = existing ? `${existing}\n\n${code}` : code;
        fs.writeFileSync(testFile, newContent, 'utf8');

        // Open the file
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(testFile));
        await vscode.window.showTextDocument(doc);

        vscode.window.showInformationMessage(`simple_model: test stub inserted into ${path.basename(testFile)}`);
    } catch (err) {
        logger.error(`failed to insert test file: ${(err as Error).message}`);
        vscode.window.showErrorMessage(`simple_model: failed to write test file — ${(err as Error).message}`);
    }
}

function getTestPanelHtml(webview: vscode.Webview, todo: Todo): string {
    const cspSource = webview.cspSource;
    const acceptance = todo.acceptance_criteria || 'No acceptance criteria defined';
    const component = todo.component || 'unknown';
    const language = 'python'; // Default, user can change

    const testStubs = generateTestStubs(todo, language);

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' ${cspSource}; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline';">
    <title>Test Generator</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #1e1e1e;
            color: #d4d4d4;
            padding: 16px;
        }
        .section {
            margin-bottom: 16px;
            padding: 12px;
            background: #252526;
            border-radius: 6px;
            border: 1px solid #3c3c3c;
        }
        h2 {
            font-size: 14px;
            color: #569cd6;
            margin-bottom: 8px;
        }
        .todo-info {
            font-size: 13px;
            line-height: 1.6;
        }
        .todo-id { color: #dcdcaa; font-weight: bold; }
        .todo-task { color: #d4d4d4; }
        .todo-status {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 11px;
            margin-left: 8px;
        }
        .status-pending { background: #4a4a4a; }
        .status-in_progress { background: #dcdcaa; color: #1e1e1e; }
        .status-done { background: #4ec9b0; color: #1e1e1e; }
        .criteria {
            font-size: 13px;
            line-height: 1.6;
            white-space: pre-wrap;
        }
        .stub {
            background: #1e1e1e;
            border: 1px solid #3c3c3c;
            border-radius: 4px;
            padding: 12px;
            margin: 8px 0;
            font-family: 'Cascadia Code', 'Fira Code', monospace;
            font-size: 12px;
            line-height: 1.5;
            white-space: pre-wrap;
            position: relative;
        }
        .stub-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 4px;
        }
        .stub-title { color: #569cd6; font-size: 12px; }
        .insert-btn {
            background: #007acc;
            color: white;
            border: none;
            padding: 4px 12px;
            border-radius: 4px;
            font-size: 11px;
            cursor: pointer;
        }
        .insert-btn:hover { background: #005f9e; }
        .lang-select {
            background: #3c3c3c;
            color: #d4d4d4;
            border: 1px solid #555;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 12px;
            margin-bottom: 12px;
        }
    </style>
</head>
<body>
    <div class="section">
        <h2>📋 Todo</h2>
        <div class="todo-info">
            <span class="todo-id">${todo.id}</span>
            <span class="todo-status status-${todo.status ?? 'pending'}">${todo.status ?? 'pending'}</span>
            <br>
            <span class="todo-task">${todo.task}</span>
            ${todo.module && todo.component ? `<br><small style="color: #858585">${todo.module}/${todo.component}</small>` : ''}
        </div>
    </div>

    <div class="section">
        <h2>✅ Acceptance Criteria</h2>
        <div class="criteria">${escapeHtml(acceptance)}</div>
    </div>

    <div class="section">
        <h2>🧪 Suggested Tests</h2>
        <select class="lang-select" id="lang-select">
            <option value="python">Python</option>
            <option value="typescript">TypeScript</option>
            <option value="rust">Rust</option>
            <option value="go">Go</option>
        </select>
        <div id="stubs">
            ${testStubs.map((stub, i) => `
                <div class="stub-header">
                    <span class="stub-title">${stub.name}</span>
                    <button class="insert-btn" onclick="insertTest(${i})">Insert to file</button>
                </div>
                <div class="stub">${escapeHtml(stub.code)}</div>
            `).join('')}
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        const testStubs = ${JSON.stringify(testStubs)};
        const component = '${component}';

        function insertTest(index) {
            const lang = document.getElementById('lang-select').value;
            vscode.postMessage({
                type: 'insertTest',
                code: testStubs[index].code,
                language: lang,
                component: component
            });
        }

        document.getElementById('lang-select').addEventListener('change', () => {
            // Request new stubs for selected language
            vscode.postMessage({ type: 'languageChanged', language: document.getElementById('lang-select').value });
        });

        window.addEventListener('message', event => {
            if (event.data.type === 'showTodo') {
                location.reload();
            }
        });
    </script>
</body>
</html>`;
}

interface TestStub {
    name: string;
    code: string;
}

function generateTestStubs(todo: Todo, language: string): TestStub[] {
    const component = todo.component ?? 'Component';
    const acceptance = todo.acceptance_criteria ?? '';

    // Parse acceptance criteria into Given/When/Then
    const parts = acceptance.split(/[.。]/).filter(s => s.trim());

    switch (language) {
        case 'python':
            return [
                {
                    name: `test_${component.toLowerCase()}_happy_path`,
                    code: `def test_${component.toLowerCase()}_happy_path():
    # Given: ${parts[0] || 'a valid input'}
    # When: ${component} is called
    # Then: ${parts[1] || 'expected output is produced'}
    # Acceptance: ${acceptance}
    pass`,
                },
                {
                    name: `test_${component.toLowerCase()}_error_handling`,
                    code: `def test_${component.toLowerCase()}_error_handling():
    # Given: an invalid input
    # When: ${component} is called
    # Then: an appropriate error is raised
    pass`,
                },
            ];
        case 'typescript':
            return [
                {
                    name: `${component} happy path`,
                    code: `describe('${component}', () => {
    it('should ${parts[0] || 'work correctly'}', () => {
        // Given: ${parts[0] || 'a valid input'}
        // When: ${component} is called
        // Then: ${parts[1] || 'expected output is produced'}
        // Acceptance: ${acceptance}
    });
});`,
                },
            ];
        case 'rust':
            return [
                {
                    name: `test_${component.toLowerCase()}`,
                    code: `#[test]
fn test_${component.toLowerCase()}_happy_path() {
    // Given: ${parts[0] || 'a valid input'}
    // When: ${component} is called
    // Then: ${parts[1] || 'expected output is produced'}
    // Acceptance: ${acceptance}
    todo!()
}`,
                },
            ];
        case 'go':
            return [
                {
                    name: `Test${component}`,
                    code: `func Test${component}_HappyPath(t *testing.T) {
    // Given: ${parts[0] || 'a valid input'}
    // When: ${component} is called
    // Then: ${parts[1] || 'expected output is produced'}
    // Acceptance: ${acceptance}
    t.Fatal("not implemented")
}`,
                },
            ];
        default:
            return [];
    }
}

function escapeHtml(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
