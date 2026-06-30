// src/commands/nextTodo.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import type { CommandDeps } from './index';

interface NextTodoPayload {
    id?: string;
    task?: string;
    priority?: string;
    component?: string;
    module?: string;
    blocks?: string[];
    status?: string;
    error?: string;
}

export function registerNextTodo(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.nextTodo, async () => {
        await deps.preflight.run('next todo requested');

        const r = await deps.cli.run<NextTodoPayload>({
            args: ['--next'],
            parse: (raw) => {
                // bootstrap.sh --next prints JSON to stdout with NO `--json` flag
                try {
                    return JSON.parse(raw) as NextTodoPayload;
                } catch {
                    return { error: raw };
                }
            },
        });

        const data = r.ok ? r.data : null;
        if (isFailure(r) || !data?.id) {
            const msg = data?.error ?? r.ok ? 'no pending todo' : r.errorMessage;
            vscode.window.showInformationMessage(`simple_model: ${msg}`);
            return;
        }

        const action = await vscode.window.showInformationMessage(
            `Next todo: [${data.priority?.toUpperCase() ?? '?'}] ${data.id} — ${data.task}`,
            { modal: true },
            'Claim',
            'Explain component',
            'Show details'
        );

        if (action === 'Claim') {
            await vscode.commands.executeCommand(CMD.claimTodo, undefined, data.id);
        } else if (action === 'Explain component' && data.component) {
            await vscode.commands.executeCommand(CMD.explainComponent, undefined, data.component);
        }
    }));
}