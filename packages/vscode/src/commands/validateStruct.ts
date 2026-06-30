// src/commands/validateStruct.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import type { CommandDeps } from './index';

export function registerValidateStruct(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.validateStruct, async () => {
        const r = await deps.cli.runStreaming({ args: ['--validate'] });
        if (r !== 0) {
            vscode.window.showErrorMessage(`simple_model: validate failed (exit ${r})`);
        } else {
            vscode.window.showInformationMessage('simple_model: struct.json valid');
        }
    }));
}