// src/commands/resetTodo.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { readJsonSafeAsync } from '../util/json';
import type { DevQueue } from '../types/devQueue';
import type { CommandDeps } from './index';

export function registerResetTodo(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.resetTodo, async (_uri?: vscode.Uri, todoIdFromArg?: string) => {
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
                    if (t.status === 'in_progress' || t.status === 'done') {
                        items.push({
                            label: t.id,
                            description: t.task,
                            detail: `${t.status} · ${t.module}/${t.component}`,
                        });
                    }
                }
            }
            if (items.length === 0) {
                vscode.window.showInformationMessage('simple_model: no resettable todo');
                return;
            }
            const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Pick a todo to reset to pending' });
            if (!pick) return;
            todoId = pick.label;
        }
        if (!todoId) return;

        const r = await deps.cli.runStreaming({ args: ['--reset', todoId] });
        if (r === 0) {
            vscode.window.showInformationMessage(`simple_model: reset ${todoId}`);
            deps.tree.refresh();
            deps.statusBar.update();
        } else {
            vscode.window.showErrorMessage(`simple_model: reset failed (exit ${r})`);
        }
    }));
}