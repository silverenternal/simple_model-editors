// src/commands/openCanvas.ts
import * as vscode from 'vscode';
import type { CommandDeps } from './index';
import { CMD } from '../cli/commandIds';
import { openCanvasPanel } from '../views/canvas/canvasPanel';

export function registerOpenCanvas(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(
        vscode.commands.registerCommand(CMD.openCanvas, async () => {
            await openCanvasPanel(deps.logger, deps.cli, deps.paths);
        }),
    );
}
