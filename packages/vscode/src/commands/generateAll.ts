// src/commands/generateAll.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerGenerateAll(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.generateAll, async () => {
        const ok = await vscode.window.showWarningMessage(
            'simple_model: generate all targets (writes to generated/) — proceed?',
            { modal: true },
            'Generate'
        );
        if (ok !== 'Generate') return;

        const r = await deps.cli.runStreaming({ args: ['--target', 'all'] });
        if (r === 0) {
            vscode.window.showInformationMessage('simple_model: all targets generated');
            deps.tree.refresh();
            deps.dashboard.update();
        } else {
            vscode.window.showErrorMessage(`simple_model: generate failed (exit ${r})`);
        }
    }));
}