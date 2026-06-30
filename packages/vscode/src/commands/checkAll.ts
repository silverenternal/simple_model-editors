// src/commands/checkAll.ts — `simple_model.checkAll`
//
// Wraps `--check-all --json`. Runs both --check-imports and --check-impl
// in one round trip and aggregates the findings. We publish both kinds
// of diagnostics to separate collections so the Problems panel keeps
// them in distinct buckets.

import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import type { CommandDeps } from './index';

interface CheckFinding {
    severity?: 'error' | 'warning' | 'info';
    message?: string;
    path?: string;
    component?: string;
    missing?: string;
    line?: number;
    column?: number;
}

interface CheckReport {
    summary?: {
        ok?: boolean;
        total?: number;
        broken?: number;
    };
    findings?: CheckFinding[];
    imports?: CheckReport;
    impl?: CheckReport;
}

export function registerCheckAll(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    const collection = vscode.languages.createDiagnosticCollection('simple_model.check-all');
    ctx.subscriptions.push(collection);

    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.checkAll, async () => {
        const r = await deps.cli.run<CheckReport>({
            args: ['--check-all'],
            parse: (raw) => {
                try {
                    return JSON.parse(raw) as CheckReport;
                } catch {
                    return { findings: [] };
                }
            },
        });

        const ok = r.ok;
        const data = ok ? r.data : { findings: [] };
        const allFindings = collectAllFindings(data);
        const diags: vscode.Diagnostic[] = allFindings.map((f) => findingToDiagnostic(f));

        collection.clear();
        if (deps.paths.structFile) {
            const uri = vscode.Uri.file(deps.paths.structFile);
            collection.set(uri, diags);
        }

        const ch = deps.logger.channel;
        ch.appendLine('=== simple_model --check-all ===');
        ch.appendLine(JSON.stringify(data, null, 2));
        ch.appendLine(`--- ${allFindings.length} finding(s)`);

        if (ok && allFindings.length === 0) {
            vscode.window.setStatusBarMessage('simple_model: check-all clean', 4000);
            return;
        }
        if (allFindings.length > 0) {
            vscode.window.showWarningMessage(
                `simple_model: check-all — ${allFindings.length} issue(s)`,
            );
        }

        if (isFailure(r)) {
            vscode.window.showErrorMessage(`simple_model: --check-all failed — ${r.errorMessage}`);
        }
    }));
}

function collectAllFindings(data: CheckReport): CheckFinding[] {
    if (!data) return [];
    const out: CheckFinding[] = [];
    if (Array.isArray(data.findings)) out.push(...data.findings);
    if (data.imports?.findings) out.push(...data.imports.findings);
    if (data.impl?.findings) out.push(...data.impl.findings);
    return out;
}

function findingToDiagnostic(f: CheckFinding): vscode.Diagnostic {
    const severity: vscode.DiagnosticSeverity =
        f.severity === 'warning' ? vscode.DiagnosticSeverity.Warning
        : f.severity === 'info' ? vscode.DiagnosticSeverity.Information
        : vscode.DiagnosticSeverity.Error;

    const line = Math.max(0, (f.line ?? 1) - 1);
    const col = Math.max(0, (f.column ?? 1) - 1);
    const range = new vscode.Range(line, col, line, col);

    const msg = f.message ?? 'check finding';
    const diag = new vscode.Diagnostic(range, msg, severity);
    diag.source = 'simple_model.check-all';
    if (f.path) {
        diag.code = { value: f.path, target: vscode.Uri.parse('simple_model://check-all') };
    }
    return diag;
}
