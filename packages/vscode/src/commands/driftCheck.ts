// src/commands/driftCheck.ts — `simple_model.driftCheck`
//
// Wraps `--drift --json`. The command checks whether struct.json on disk
// matches the SHA-256 stored in generated/.bootstrap/state.json. If they
// diverge, the AI context (AGENTS.md, dev_queue.json, context.json) is
// stale and needs a re-run.
//
// On success (no drift): show green status bar + concise log line.
// On drift:        show warning status bar, dump the JSON report to the
//                  OutputChannel, and offer "Regenerate AI context".

import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import type { CommandDeps } from './index';

interface DriftReport {
    drifted: boolean;
    struct_hash?: string;
    stored_hash?: string;
    current_hash?: string;
    files_changed?: string[];
    schema_version?: string;
}

export function registerDriftCheck(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.driftCheck, async () => {
        const r = await deps.cli.run<DriftReport | DriftReport[] | unknown>({
            args: ['--drift'],
            parse: (raw) => {
                // --drift with --json yields a JSON object. The wrapper CLI
                // appends `--json` for us; tolerate either a single object
                // or an array (some versions emit one item per drifted file).
                try {
                    return JSON.parse(raw);
                } catch {
                    return { drifted: false };
                }
            },
        });

        if (isFailure(r)) {
            vscode.window.showErrorMessage(`simple_model: drift check failed — ${r.errorMessage}`);
            return;
        }

        const reports = normaliseReports(r.data);
        const anyDrift = reports.some((rep) => rep.drifted);
        const ch = deps.logger.channel;

        ch.appendLine('=== simple_model drift check ===');
        for (const rep of reports) {
            ch.appendLine(JSON.stringify(rep, null, 2));
        }
        ch.appendLine(`--- ${reports.length} report(s), drift=${anyDrift}`);

        if (!anyDrift) {
            vscode.window.setStatusBarMessage('simple_model: no drift', 4000);
            // Refresh UI surfaces (status bar shows the in-sync colour now).
            deps.statusBar.update();
            deps.tree.refresh();
            return;
        }

        const driftCount = reports.filter((rep) => rep.drifted).length;
        vscode.window.setStatusBarMessage(`simple_model: drift detected (${driftCount})`, 6000);
        deps.statusBar.update();

        // Offer the obvious next action.
        const choice = await vscode.window.showWarningMessage(
            `simple_model: ${driftCount} drift(s) detected — regenerate AI context?`,
            'Regenerate',
            'Dismiss',
        );
        if (choice === 'Regenerate') {
            await vscode.commands.executeCommand(CMD.runPreFlight);
        }
    }));
}

/**
 * Defensive normaliser — the bootstrap.sh `--drift --json` payload has been
 * emitted as either a single object or a list across versions, so accept
 * either and always return an array of report objects.
 */
function normaliseReports(raw: unknown): DriftReport[] {
    if (!raw) return [];
    if (Array.isArray(raw)) {
        return raw.filter((r): r is DriftReport => !!r && typeof r === 'object');
    }
    if (typeof raw === 'object') {
        return [raw as DriftReport];
    }
    return [];
}
