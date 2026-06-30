// src/commands/initProject.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { notifyOnFailure } from './_shared';
import type { CommandDeps } from './index';
import { inputBoxOrCancel } from './_shared';

export function registerInitProject(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.initProject, async () => {
        const template = await inputBoxOrCancel('Template name (e.g. web_spa, backend_api, llm_agent)', 'simple_model template:');
        if (!template) return;

        const fromUrl = await inputBoxOrCancel('Optional: URL to fetch template from (leave blank to use local)');
        const args = ['--init', '--template', template];
        if (fromUrl) args.push('--from-url', fromUrl);

        const r = await deps.cli.runStreaming({ args });
        if (r !== 0) {
            vscode.window.showErrorMessage(`simple_model: init failed (exit ${r})`);
        } else {
            vscode.window.showInformationMessage(`simple_model: project initialised from template "${template}"`);
            deps.tree.refresh();
            deps.statusBar.update();
        }
    }));
}