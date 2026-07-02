// src/commands/cancelPreflight.ts
import * as vscode from 'vscode';
import type { CommandDeps } from './index';
import { CMD } from '../cli/commandIds';

export function registerCancelPreflight(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(
        vscode.commands.registerCommand(CMD.cancelPreflight, () => {
            if (deps.preflight.isRunning) {
                deps.preflight.cancel();
                vscode.window.showInformationMessage('simple_model: pre-flight cancelled');
            } else {
                vscode.window.showInformationMessage('simple_model: no pre-flight running');
            }
        }),
    );
}
