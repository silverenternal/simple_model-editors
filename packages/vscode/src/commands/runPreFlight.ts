// src/commands/runPreFlight.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerRunPreFlight(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.runPreFlight, async () => {
        const targets = deps.settings.preflight.targets;
        const r = await deps.cli.runStreaming({ args: ['--target', targets] });
        if (r === 0) {
            vscode.window.showInformationMessage(`simple_model: pre-flight regenerated ${targets}`);
            deps.tree.refresh();
            deps.statusBar.update();
        } else {
            vscode.window.showErrorMessage(`simple_model: pre-flight failed (exit ${r})`);
        }
    }));
}