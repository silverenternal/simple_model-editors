// src/commands/_shared.ts — small helpers reused by every command
import * as vscode from 'vscode';
import type { BootstrapCli } from '../cli/bootstrapCli';
import { isFailure } from '../types/bootstrapResult';

export async function notifyOnFailure(
    cli: BootstrapCli,
    label: string,
    result: Awaited<ReturnType<BootstrapCli['run']>>,
): Promise<void> {
    if (isFailure(result)) {
        vscode.window.showErrorMessage(`simple_model: ${label} failed — ${result.errorMessage}`);
    }
}

export function quickPickOrCancel<T extends vscode.QuickPickItem>(
    placeHolder: string,
    items: T[],
): Promise<T | undefined> {
    return new Promise((resolve) => {
        const picker = vscode.window.createQuickPick<T>();
        picker.placeholder = placeHolder;
        picker.items = items;
        picker.canSelectMany = false;
        let resolved = false;
        const onAccept = () => {
            if (resolved) return; resolved = true;
            const sel = picker.selectedItems[0];
            picker.dispose();
            resolve(sel);
        };
        const onHide = () => {
            if (resolved) return; resolved = true;
            picker.dispose();
            resolve(undefined);
        };
        picker.onDidAccept(onAccept);
        picker.onDidHide(onHide);
        picker.show();
    });
}

export async function inputBoxOrCancel(placeHolder: string, prompt?: string): Promise<string | undefined> {
    return vscode.window.showInputBox({ placeHolder, prompt });
}