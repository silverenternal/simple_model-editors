// src/commands/planGenerate.ts — dry-run generate
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerPlanGenerate(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.planGenerate, async () => {
        const target = await vscode.window.showQuickPick(
            ['all', 'agents,context,queue', 'viz', 'python,rust,go,typescript'],
            { placeHolder: 'Which target to plan?' }
        );
        if (!target) return;

        await deps.cli.runStreaming({ args: ['--plan', '--target', target] });
    }));
}