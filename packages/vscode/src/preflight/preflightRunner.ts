// src/preflight/preflightRunner.ts
//
// Ensures `.ai/` (AGENTS.md + context.json + dev_queue) is fresh before any
// AI workflow command runs. Compares SHA-256 of struct.json with
// `.bootstrap/state.json::struct_hash`. If stale OR `.ai/` is missing,
// re-runs `--target agents,context,queue`.

import * as vscode from 'vscode';
import type { Logger } from '../util/logger';
import type { SimpleModelSettings } from '../util/settings';
import type { ResolvedPaths } from '../cli/paths';
import type { BootstrapCli } from '../cli/bootstrapCli';
import { readJsonSafeAsync, sha256File } from '../util/json';
import type { State } from '../types/state';

export class PreflightRunner {
    private running = false;
    private lastReason = '';

    constructor(
        private readonly cli: BootstrapCli,
        private readonly paths: ResolvedPaths,
        private readonly settings: SimpleModelSettings,
        private readonly logger: Logger,
    ) {}

    /**
     * Evaluate whether pre-flight is needed. If yes, run it.
     * Safe to call multiple times concurrently — only one regen runs.
     */
    async evaluate(): Promise<void> {
        if (!this.settings.preflight.enabled) return;
        if (this.running) return;

        const state = await readJsonSafeAsync<State>(this.paths.stateFile);
        const currentHash = sha256File(this.paths.structFile);
        const stale = !state?.struct_hash || state.struct_hash !== currentHash;

        if (stale) {
            await this.run('struct hash drift');
        }
    }

    /**
     * Force a regen. Always runs (no dedup) unless already running.
     */
    async run(reason: string): Promise<void> {
        if (!this.settings.preflight.enabled) return;
        if (this.running) {
            this.logger.debug(`pre-flight already running, skipping (reason: ${reason})`);
            return;
        }
        this.running = true;
        this.lastReason = reason;
        this.logger.info(`pre-flight: regenerating AI context (${reason})`);

        try {
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: `simple_model: pre-flight (${reason})…` },
                async () => {
                    const r = await this.cli.runStreaming({
                        args: ['--target', this.settings.preflight.targets],
                    });
                    if (r !== 0) {
                        vscode.window.showWarningMessage(`simple_model: pre-flight failed (exit ${r})`);
                    }
                }
            );
        } finally {
            this.running = false;
        }
    }

    get lastRunReason(): string {
        return this.lastReason;
    }
}