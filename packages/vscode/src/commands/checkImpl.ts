// src/commands/checkImpl.ts — `simple_model.checkImpl`
//
// Wraps `--check-impl --json`. Schema-aware symbol-vs-exports check:
// each generated file should match the schema. Surfaces findings as
// Problems-panel diagnostics on struct.json.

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
        total_symbols?: number;
        broken?: number;
    };
    findings?: CheckFinding[];
}

export function registerCheckImpl(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    const collection = vscode.languages.createDiagnosticCollection('simple_model.check-impl');
    ctx.subscriptions.push(collection);

    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.checkImpl, async () => {
        const r = await deps.cli.run<CheckReport | CheckFinding[] | unknown>({
            args: ['--check-impl'],
            parse: (raw) => {
                try {
                    return JSON.parse(raw);
                } catch {
                    return { findings: [] };
                }
            },
        });

        const ok = r.ok;
        const { findings, summary } = normalise(ok ? r.data : null);
        const diags: vscode.Diagnostic[] = findings.map((f) => findingToDiagnostic(f));

        collection.clear();
        if (deps.paths.structFile) {
            const uri = vscode.Uri.file(deps.paths.structFile);
            collection.set(uri, diags);
        }

        const ch = deps.logger.channel;
        ch.appendLine(`=== simple_model --check-impl ===`);
        ch.appendLine(JSON.stringify({ ok, summary, findings }, null, 2));
        ch.appendLine(`--- ${findings.length} finding(s)`);

        if (ok && findings.length === 0) {
            vscode.window.setStatusBarMessage('simple_model: check-impl clean', 4000);
            return;
        }
        if ((summary?.broken ?? findings.length) > 0) {
            vscode.window.showWarningMessage(
                `simple_model: check-impl — ${summary?.broken ?? findings.length} issue(s)`,
            );
        }

        if (isFailure(r)) {
            vscode.window.showErrorMessage(`simple_model: --check-impl failed — ${r.errorMessage}`);
        }
    }));
}

function normalise(raw: unknown): { findings: CheckFinding[]; summary?: CheckReport['summary'] } {
    if (!raw) return { findings: [] };
    if (Array.isArray(raw)) {
        return { findings: raw.filter((f): f is CheckFinding => !!f && typeof f === 'object') };
    }
    if (typeof raw === 'object') {
        const rep = raw as CheckReport;
        return { findings: rep.findings ?? [], summary: rep.summary };
    }
    return { findings: [] };
}

function findingToDiagnostic(f: CheckFinding): vscode.Diagnostic {
    const severity: vscode.DiagnosticSeverity =
        f.severity === 'warning' ? vscode.DiagnosticSeverity.Warning
        : f.severity === 'info' ? vscode.DiagnosticSeverity.Information
        : vscode.DiagnosticSeverity.Error;

    const line = Math.max(0, (f.line ?? 1) - 1);
    const col = Math.max(0, (f.column ?? 1) - 1);
    const range = new vscode.Range(line, col, line, col);

    const msg = f.message ?? (f.missing ? `missing export: ${f.missing}` : 'impl finding');
    const diag = new vscode.Diagnostic(range, msg, severity);
    diag.source = 'simple_model.check-impl';
    if (f.path) {
        diag.code = { value: f.path, target: vscode.Uri.parse('simple_model://check-impl') };
    }
    return diag;
}
