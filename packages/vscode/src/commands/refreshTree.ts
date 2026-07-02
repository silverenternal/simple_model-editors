// src/commands/refreshTree.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerRefreshTree(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.refreshTree, () => {
        deps.tree.refresh();
        deps.dashboard.update();
        deps.logger.debug('tree + sidebar refreshed');
    }));
}
