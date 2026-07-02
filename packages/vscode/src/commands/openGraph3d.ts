// src/commands/openGraph3d.ts
import * as vscode from 'vscode';
import type { CommandDeps } from './index';
import { CMD } from '../cli/commandIds';
import { openGraph3dPanel } from '../views/graph3d/graph3dPanel';

export function registerOpenGraph3d(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(
        vscode.commands.registerCommand(CMD.openGraph3d, async () => {
            await openGraph3dPanel(deps.logger, deps.paths);
        }),
    );
}
