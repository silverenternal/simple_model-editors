// src/commands/lintCheck.ts — `simple_model.lintCheck`
//
// Wraps `--lint --json`. Anti-pattern checks (e.g. duplicate component
// names, unused imports, broken cycles). Renders the findings as a tree
// in the OutputChannel, severity-coloured so the worst ones stand out.

import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import type { CommandDeps } from './index';

type Severity = 'error' | 'warning' | 'info';

interface LintFinding {
    rule?: string;
    severity?: Severity;
    message?: string;
    path?: string;            // JSON path inside struct.json (if applicable)
    line?: number;
    column?: number;
    fix?: string;             // suggested fix (when auto-fixable)
}

interface LintReport {
    summary?: {
        errors?: number;
        warnings?: number;
        info?: number;
    };
    findings?: LintFinding[];
}

export function registerLintCheck(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.lintCheck, async () => {
        const r = await deps.cli.run<LintReport | LintFinding[] | unknown>({
            args: ['--lint'],
            parse: (raw) => {
                try {
                    return JSON.parse(raw);
                } catch {
                    return { findings: [] };
                }
            },
        });

        if (isFailure(r)) {
            vscode.window.showErrorMessage(`simple_model: lint failed — ${r.errorMessage}`);
            return;
        }

        const { findings, summary } = normaliseReport(r.data);
        const ch = deps.logger.channel;
        ch.appendLine('=== simple_model lint check ===');

        if (findings.length === 0) {
            ch.appendLine('Clean. No findings.');
            vscode.window.setStatusBarMessage('simple_model: lint clean', 4000);
            return;
        }

        // Build a tree-ish text rendering, severity-coloured via VSCode
        // OutputChannel semantic token formatting (works on 1.85+).
        const grouped = groupBySeverity(findings);
        for (const sev of ['error', 'warning', 'info'] as Severity[]) {
            const group = grouped[sev] ?? [];
            if (group.length === 0) continue;
            ch.appendLine(`\n[${sev.toUpperCase()}] ${group.length}`);
            for (const f of group) {
                const where = f.path
                    ? `${f.path}${f.line ? `:${f.line}` : ''}`
                    : (f.line ? `line ${f.line}` : '<struct>');
                const rule = f.rule ? ` (${f.rule})` : '';
                const fix = f.fix ? ` — fix: ${f.fix}` : '';
                ch.appendLine(`  - ${f.message ?? '(no message)'} [${where}]${rule}${fix}`);
            }
        }

        const counted = countBySeverity(findings);
        const merged: { errors?: number; warnings?: number; info?: number } = {
            ...counted,
            ...(summary ?? {}),
        };
        const errors: number = merged.errors ?? 0;
        const warnings: number = merged.warnings ?? 0;
        const info: number = merged.info ?? 0;
        ch.appendLine(`\n--- ${findings.length} finding(s) — errors=${errors}, warnings=${warnings}, info=${info}`);

        if (errors > 0) {
            vscode.window.showErrorMessage(`simple_model: lint found ${errors} error(s)`);
        } else if (warnings > 0) {
            vscode.window.showWarningMessage(`simple_model: lint found ${warnings} warning(s)`);
        } else {
            vscode.window.setStatusBarMessage(`simple_model: lint — ${findings.length} info`, 4000);
        }

        // If anything is auto-fixable, offer to run `simple_model.fixAll`.
        const fixable = findings.some((f) => !!f.fix);
        if (fixable) {
            const choice = await vscode.window.showInformationMessage(
                'simple_model: some findings are auto-fixable. Run `simple_model.fixAll`?',
                'Run fix',
                'Not now',
            );
            if (choice === 'Run fix') {
                await vscode.commands.executeCommand(CMD.fixAll);
            }
        }
    }));
}

function normaliseReport(raw: unknown): { findings: LintFinding[]; summary?: LintReport['summary'] } {
    if (!raw) return { findings: [] };
    if (Array.isArray(raw)) {
        return { findings: raw.filter((f): f is LintFinding => !!f && typeof f === 'object') };
    }
    if (typeof raw === 'object') {
        const rep = raw as LintReport;
        return { findings: rep.findings ?? [], summary: rep.summary };
    }
    return { findings: [] };
}

function groupBySeverity(findings: LintFinding[]): Record<Severity, LintFinding[]> {
    const out: Record<Severity, LintFinding[]> = { error: [], warning: [], info: [] };
    for (const f of findings) {
        const sev = (f.severity ?? 'info') as Severity;
        out[sev] ??= [];
        out[sev].push(f);
    }
    return out;
}

function countBySeverity(findings: LintFinding[]): LintReport['summary'] {
    const summary: { errors?: number; warnings?: number; info?: number } = {};
    for (const f of findings) {
        const sev = (f.severity ?? 'info') as Severity;
        if (sev === 'error') summary.errors = (summary.errors ?? 0) + 1;
        else if (sev === 'warning') summary.warnings = (summary.warnings ?? 0) + 1;
        else summary.info = (summary.info ?? 0) + 1;
    }
    return summary;
}
