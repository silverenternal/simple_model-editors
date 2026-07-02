// src/commands/openPreview.ts
import * as vscode from 'vscode';
import type { CommandDeps } from './index';
import { CMD } from '../cli/commandIds';
import { openPreviewPanel } from '../views/preview/previewPanel';

export function registerOpenPreview(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(
        vscode.commands.registerCommand(CMD.openPreview, async () => {
            await openPreviewPanel(deps.logger, deps.cli, deps.paths);
        }),
    );
}
