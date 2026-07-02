// src/commands/openCompanion.ts
// AI Architect is in the Dashboard sidebar view.
// This command focuses the dashboard.
import * as vscode from 'vscode';
import type { CommandDeps } from './index';
import { CMD } from '../cli/commandIds';

export function registerOpenCompanion(ctx: vscode.ExtensionContext, _deps: CommandDeps): void {
    ctx.subscriptions.push(
        vscode.commands.registerCommand(CMD.openCompanion, async () => {
            await vscode.commands.executeCommand('simple_model.dashboard.focus');
        }),
    );
}
