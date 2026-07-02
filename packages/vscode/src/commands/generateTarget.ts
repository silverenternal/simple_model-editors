// src/commands/generateTarget.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

const TARGETS = [
    { label: 'AI context',     description: 'AGENTS.md + .ai/context.json + dev_queue',        target: 'agents,context,queue' },
    { label: 'Visualization',  description: 'docs/ARCHITECTURE.md + architecture.html',       target: 'viz' },
    { label: 'Python',         description: 'generated/python/* (class per component)',      target: 'python' },
    { label: 'Rust',           description: 'generated/rust/* (pub struct per component)',  target: 'rust' },
    { label: 'Go',             description: 'generated/go/* (struct + method per component)', target: 'go' },
    { label: 'TypeScript',     description: 'generated/typescript/* (interface + class)',   target: 'typescript' },
    { label: 'All',            description: 'Every target above',                            target: 'all' },
];

export function registerGenerateTarget(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.generateTarget, async () => {
        const pick = await vscode.window.showQuickPick(TARGETS, { placeHolder: 'Pick a target to generate' });
        if (!pick) return;

        const r = await deps.cli.runStreaming({ args: ['--target', pick.target] });
        if (r === 0) {
            vscode.window.showInformationMessage(`simple_model: target "${pick.label}" generated`);
            deps.tree.refresh();
            deps.dashboard.update();
        } else {
            vscode.window.showErrorMessage(`simple_model: generate target failed (exit ${r})`);
        }
    }));
}