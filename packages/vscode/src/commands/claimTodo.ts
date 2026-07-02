// src/commands/claimTodo.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { readJsonSafeAsync } from '../util/json';
import type { DevQueue } from '../types/devQueue';
import type { CommandDeps } from './index';

export function registerClaimTodo(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.claimTodo, async (_uri?: vscode.Uri, todoIdFromArg?: string) => {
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
                    if (t.status === 'pending') {
                        items.push({
                            label: `[${t.priority ?? '?'}] ${t.id}`,
                            description: t.task,
                            detail: `${t.module}/${t.component}`,
                        });
                    }
                }
            }
            if (items.length === 0) {
                vscode.window.showInformationMessage('simple_model: no pending todo to claim');
                return;
            }
            const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Pick a todo to claim' });
            if (!pick) return;
            todoId = pick.label.split(' ', 2)[1];
        }
        if (!todoId) return;

        await deps.preflight.run('claim todo');
        const r = await deps.cli.runStreaming({ args: ['--claim', todoId] });
        if (r === 0) {
            vscode.window.showInformationMessage(`simple_model: claimed ${todoId}`);
            deps.tree.refresh();
            deps.dashboard.update();
        } else {
            vscode.window.showErrorMessage(`simple_model: claim failed (exit ${r})`);
        }
    }));
}