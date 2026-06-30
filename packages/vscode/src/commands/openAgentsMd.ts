// src/commands/openAgentsMd.ts
import * as vscode from 'vscode';
import * as fs from 'fs';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerOpenAgentsMd(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.openAgentsMd, async () => {
        if (!fs.existsSync(deps.paths.agentsMdFile)) {
            const run = await vscode.window.showWarningMessage(
                'AGENTS.md not generated yet — run "Generate: AI context" first?',
                'Generate',
                'Cancel'
            );
            if (run === 'Generate') {
                await vscode.commands.executeCommand(CMD.generateTarget);
            }
            return;
        }
        const uri = vscode.Uri.file(deps.paths.agentsMdFile);
        await vscode.window.showTextDocument(uri);
    }));
}