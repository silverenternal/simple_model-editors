// src/commands/openDevQueue.ts
import * as vscode from 'vscode';
import * as fs from 'fs';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerOpenDevQueue(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.openDevQueue, async () => {
        if (!fs.existsSync(deps.paths.devQueueMdFile)) {
            vscode.window.showWarningMessage('dev_queue.md not generated yet — run "Generate: AI context" first.');
            return;
        }
        const uri = vscode.Uri.file(deps.paths.devQueueMdFile);
        await vscode.window.showTextDocument(uri);
    }));
}