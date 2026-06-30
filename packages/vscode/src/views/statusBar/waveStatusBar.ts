// src/views/statusBar/waveStatusBar.ts
//
// Left-side status bar item showing wave count + pending/in-progress/done.
// Background turns warning color when struct hash drifts (drift warning).
// Click → statusReport command.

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

    constructor(
        private readonly settings: SimpleModelSettings,
        private readonly logger: Logger,
    ) {
        this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
        this.item.command = CMD.statusReport;
        this.item.tooltip = 'simple_model: project status (click)';
        this.item.show();
    }

    setPaths(paths: ResolvedPaths): void {
        this.paths = paths;
    }

    update(): void {
        if (!this.paths) return;
        const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
        const state = readJsonSafe<State>(this.paths.stateFile);
        const drift = this.checkDrift(state);

        if (!queue) {
            this.item.text = '$(project) simple_model: pre-flight needed';
            this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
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
            .replace('{drift}', drift ? ' (DRIFT!)' : '');

        this.item.backgroundColor = drift
            ? new vscode.ThemeColor('statusBarItem.warningBackground')
            : undefined;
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

    private checkDrift(state: State | null): boolean {
        if (!this.paths?.structFile || !fs.existsSync(this.paths.structFile)) return false;
        if (!state?.struct_hash) return true;
        try {
            const cur = sha256File(this.paths.structFile);
            return cur !== state.struct_hash;
        } catch {
            return false;
        }
    }
}