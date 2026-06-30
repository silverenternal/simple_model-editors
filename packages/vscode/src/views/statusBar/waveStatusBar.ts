// src/views/statusBar/waveStatusBar.ts
//
// Left-side status bar item showing wave count + pending/in-progress/done.
// Background turns warning color when struct hash drifts (drift warning).
// Click behaviour:
//   - In sync   → opens `simple_model.statusReport` (project status SPA)
//   - Drifted   → opens `simple_model.driftCheck` (Issues panel + regen offer)
//
// Tooltip always includes a concise drift summary so the user gets a
// preview without clicking.

import * as vscode from 'vscode';
import * as fs from 'fs';
import type { Logger } from '../../util/logger';
import type { SimpleModelSettings } from '../../util/settings';
import type { ResolvedPaths } from '../../cli/paths';
import { CMD } from '../../cli/commandIds';
import { readJsonSafe, sha256File } from '../../util/json';
import type { State } from '../../types/state';
import type { DevQueue } from '../../types/devQueue';

interface Totals {
    total: number;
    done: number;
    inProgress: number;
    pending: number;
    waves: number;
}

const ZERO: Totals = { total: 0, done: 0, inProgress: 0, pending: 0, waves: 0 };

export class WaveStatusBar {
    readonly item: vscode.StatusBarItem;
    private paths?: ResolvedPaths;
    private cachedDrift = false;

    constructor(
        private readonly settings: SimpleModelSettings,
        private readonly logger: Logger,
    ) {
        this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
        this.item.tooltip = 'simple_model: project status (click)';
        this.item.show();
    }

    setPaths(paths: ResolvedPaths): void {
        this.paths = paths;
    }

    /**
     * Re-run only the drift-detection block — useful when the user just
     * edits struct.json but does not change any of the AI-context files.
     * Returns the current drift state (true = drifted).
     */
    refreshDrift(): boolean {
        this.update();
        return this.cachedDrift;
    }

    /**
     * Recompute totals + drift and update the status bar text/colour.
     */
    update(): void {
        if (!this.paths) return;
        const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
        const state = readJsonSafe<State>(this.paths.stateFile);
        const driftInfo = this.computeDrift(state);

        this.cachedDrift = driftInfo.drifted;

        if (!queue) {
            this.item.text = '$(project) simple_model: pre-flight needed';
            this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
            this.item.tooltip = 'simple_model: pre-flight needed — AGENTS.md/dev_queue missing';
            // While waiting for pre-flight, treat as in sync (no drift).
            this.item.command = CMD.runPreFlight;
            return;
        }

        const totals = this.computeTotals(queue);
        const tpl = this.settings.statusBar.summaryTemplate;
        this.item.text = tpl
            .replace('{current}', '1')
            .replace('{total}', String(totals.waves))
            .replace('{pending}', String(totals.pending))
            .replace('{in_progress}', String(totals.inProgress))
            .replace('{done}', String(totals.done))
            .replace('{drift}', driftInfo.drifted ? ' (DRIFT!)' : '');

        this.item.backgroundColor = driftInfo.drifted
            ? new vscode.ThemeColor('statusBarItem.warningBackground')
            : undefined;

        // Click target depends on drift state (Part 4 of Phase 3).
        this.item.command = driftInfo.drifted ? CMD.driftCheck : CMD.statusReport;

        // Always surface a quick drift summary in the tooltip.
        const driftSummary = driftInfo.drifted
            ? `\n\nDrift: struct.json changed since last pre-flight (click to run drift check)`
            : '\n\nDrift: none';
        this.item.tooltip = `simple_model status — ${totals.pending} pending, ${totals.inProgress} in progress, ${totals.done} done${driftSummary}`;
    }

    private computeTotals(q: DevQueue): Totals {
        return q.waves.reduce((acc, w) => {
            for (const t of w.todos) {
                acc.total++;
                if (t.status === 'done') acc.done++;
                else if (t.status === 'in_progress') acc.inProgress++;
                else acc.pending++;
            }
            if (w.wave > acc.waves) acc.waves = w.wave;
            return acc;
        }, { ...ZERO });
    }

    /**
     * Return whether the struct file on disk matches what was hashed
     * into state.json. Missing state.json (or missing stored hash) means
     * "needs pre-flight" — that counts as drift for UX purposes.
     */
    private computeDrift(state: State | null): { drifted: boolean } {
        if (!this.paths?.structFile || !fs.existsSync(this.paths.structFile)) {
            return { drifted: false };
        }
        if (!state?.struct_hash) return { drifted: true };
        try {
            const cur = sha256File(this.paths.structFile);
            return { drifted: cur !== state.struct_hash };
        } catch {
            return { drifted: false };
        }
    }
}
