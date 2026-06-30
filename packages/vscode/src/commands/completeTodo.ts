// src/commands/completeTodo.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { readJsonSafeAsync } from '../util/json';
import type { DevQueue } from '../types/devQueue';
import type { CommandDeps } from './index';

export function registerCompleteTodo(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.completeTodo, async (_uri?: vscode.Uri, todoIdFromArg?: string) => {
        let todoId = todoIdFromArg;
        if (!todoId) {
            const queue = await readJsonSafeAsync<DevQueue>(deps.paths.devQueueFile);
            if (!queue) {
                vscode.window.showWarningMessage('simple_model: dev_queue.json missing — run "Pre-flight" first');
                return;
            }
            const items: vscode.QuickPickItem[] = [];
            for (const w of queue.waves) {
                for (const t of w.todos) {
                    if (t.status === 'in_progress') {
                        items.push({
                            label: t.id,
                            description: t.task,
                            detail: `${t.module}/${t.component}`,
                        });
                    }
                }
            }
            if (items.length === 0) {
                vscode.window.showInformationMessage('simple_model: no in-progress todo to complete');
                return;
            }
            const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Pick a todo to mark complete' });
            if (!pick) return;
            todoId = pick.label;
        }
        if (!todoId) return;

        const summary = await vscode.window.showInputBox({
            placeHolder: 'Optional: summary of work done',
            prompt: `simple_model: completing "${todoId}"`,
        });
        const args = ['--complete', todoId];
        if (summary) args.push('--note', summary);

        const r = await deps.cli.runStreaming({ args });
        if (r === 0) {
            vscode.window.showInformationMessage(`simple_model: completed ${todoId}`);
            deps.tree.refresh();
            deps.statusBar.update();
        } else {
            vscode.window.showErrorMessage(`simple_model: complete failed (exit ${r})`);
        }
    }));
}