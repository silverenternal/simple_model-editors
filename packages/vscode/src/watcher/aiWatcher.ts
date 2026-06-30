// src/watcher/aiWatcher.ts
//
// FileSystemWatcher that fires when any of the AI workflow files change
// (.ai/dev_queue.json, .ai/state.json, .bootstrap/state.json, struct.json).
// Debounced 300 ms so back-to-back writes don't thrash the tree.

import * as vscode from 'vscode';
import type { Logger } from '../util/logger';
import type { ResolvedPaths } from '../cli/paths';

const DEBOUNCE_MS = 300;

export class AiWatcher implements vscode.Disposable {
    private readonly watchers: vscode.FileSystemWatcher[] = [];
    private timer: NodeJS.Timeout | null = null;

    constructor(
        private readonly paths: ResolvedPaths,
        private readonly onChange: () => void,
        private readonly logger: Logger,
    ) {
        const patterns: Array<[string, vscode.RelativePattern]> = [
            ['dev_queue.json',       new vscode.RelativePattern(this.paths.workspaceRoot, '.ai/dev_queue.json')],
            ['state.json (ai)',      new vscode.RelativePattern(this.paths.workspaceRoot, '.ai/state.json')],
            ['state.json (boot)',    new vscode.RelativePattern(this.paths.workspaceRoot, '.bootstrap/state.json')],
            ['struct.json',          new vscode.RelativePattern(this.paths.workspaceRoot, 'struct.json')],
        ];

        for (const [label, pattern] of patterns) {
            const w = vscode.workspace.createFileSystemWatcher(pattern);
            const trigger = () => {
                this.logger.debug(`watcher fired: ${label}`);
                this.scheduleRefresh();
            };
            w.onDidChange(trigger);
            w.onDidCreate(trigger);
            w.onDidDelete(() => {
                this.logger.warn(`${label} deleted — refresh may be incomplete`);
                this.scheduleRefresh();
            });
            this.watchers.push(w);
        }
    }

    private scheduleRefresh(): void {
        if (this.timer) clearTimeout(this.timer);
        this.timer = setTimeout(() => {
            this.timer = null;
            this.onChange();
        }, DEBOUNCE_MS);
    }

    dispose(): void {
        for (const w of this.watchers) w.dispose();
        if (this.timer) clearTimeout(this.timer);
    }
}