// src/util/settings.ts — typed accessor for `simple_model.*` configuration
import * as vscode from 'vscode';

export interface SimpleModelSettings {
    bootstrapPath: string;
    structPath: string;
    structSchemaPath: string;
    outputDir: string;
    preflight: {
        enabled: boolean;
        onSave: boolean;
        targets: string;
    };
    tree: {
        todoClickAction: 'explain' | 'claim';
        showModules: boolean;
        showWaves: boolean;
    };
    statusBar: {
        summaryTemplate: string;
    };
    cli: {
        timeoutMs: number;
    };
    validation: {
        realTime: boolean;
        onSave: boolean;
    };
}

function get<T>(key: string, fallback: T): T {
    const cfg = vscode.workspace.getConfiguration('simple_model');
    return cfg.get<T>(key, fallback);
}

/**
 * Resolve `${workspaceFolder}` token in any user-supplied path string.
 */
export function resolveWorkspaceToken(value: string, fallbackRoot: string): string {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? fallbackRoot;
    return value.replace(/\$\{workspaceFolder\}/g, root);
}

export function loadSettings(): SimpleModelSettings {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
    return {
        bootstrapPath: resolveWorkspaceToken(get('bootstrapPath', '${workspaceFolder}/bootstrap.sh'), root),
        structPath: resolveWorkspaceToken(get('structPath', '${workspaceFolder}/struct.json'), root),
        structSchemaPath: resolveWorkspaceToken(get('structSchemaPath', '${workspaceFolder}/struct.schema.json'), root),
        outputDir: resolveWorkspaceToken(get('outputDir', '${workspaceFolder}/generated'), root),
        preflight: {
            enabled: get('preflight.enabled', true),
            onSave: get('preflight.onSave', true),
            targets: get('preflight.targets', 'agents,context,queue'),
        },
        tree: {
            todoClickAction: get('tree.todoClickAction', 'explain') as 'explain' | 'claim',
            showModules: get('tree.showModules', true),
            showWaves: get('tree.showWaves', true),
        },
        statusBar: {
            summaryTemplate: get('statusBar.summaryTemplate', 'wave {current}/{total} · {pending} pending · {in_progress} in progress · {done} done'),
        },
        cli: {
            timeoutMs: get('cli.timeoutMs', 120000),
        },
        validation: {
            realTime: get('validation.realTime', true),
            onSave: get('validation.onSave', true),
        },
    };
}