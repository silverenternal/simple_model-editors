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
    private abortController: AbortController | null = null;

    constructor(
        private readonly cli: BootstrapCli,
        private readonly paths: ResolvedPaths,
        private readonly settings: SimpleModelSettings,
        private readonly logger: Logger,
    ) {}

    /**
     * Evaluate whether pre-flight is needed. If yes, run it.
     * Non-blocking: returns immediately if pre-flight is needed,
     * runs in background with progress notification.
     */
    async evaluate(): Promise<boolean> {
        if (!this.settings.preflight.enabled) return false;
        if (this.running) {
            this.logger.debug('pre-flight already running, skipping evaluate');
            return false;
        }

        const startTime = Date.now();
        const state = await readJsonSafeAsync<State>(this.paths.stateFile);
        const currentHash = sha256File(this.paths.structFile);
        const stale = !state?.struct_hash || state.struct_hash !== currentHash;

        this.logger.debug(`hash check completed in ${Date.now() - startTime}ms, stale=${stale}`);

        if (stale) {
            // Run in background - don't await
            this.run('struct hash drift');
            return true;
        }
        return false;
    }

    /**
     * Force a regen. Always runs (no dedup) unless already running.
     * Shows progress with cancel button.
     */
    async run(reason: string): Promise<void> {
        if (!this.settings.preflight.enabled) return;
        if (this.running) {
            this.logger.debug(`pre-flight already running, skipping (reason: ${reason})`);
            return;
        }

        this.running = true;
        this.lastReason = reason;
        this.abortController = new AbortController();
        const startTime = Date.now();

        this.logger.info(`pre-flight: starting (${reason})`);
        this.logger.info(`pre-flight targets: ${this.settings.preflight.targets}`);
        this.logger.info(`pre-flight timeout: ${this.settings.cli.timeoutMs}ms`);

        try {
            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: `simple_model: pre-flight (${reason})`,
                    cancellable: true,
                },
                async (progress, token) => {
                    // Wire up cancellation
                    token.onCancellationRequested(() => {
                        this.logger.info('pre-flight: cancelled by user');
                        this.abortController?.abort();
                    });

                    progress.report({ message: 'running bootstrap.sh...', increment: 0 });

                    // Log progress updates
                    const progressInterval = setInterval(() => {
                        const elapsed = Date.now() - startTime;
                        this.logger.debug(`pre-flight: running for ${elapsed}ms...`);
                        progress.report({
                            message: `running... (${Math.round(elapsed / 1000)}s)`,
                        });
                    }, 2000);

                    try {
                        const r = await this.cli.runStreaming({
                            args: ['--target', this.settings.preflight.targets],
                        });

                        clearInterval(progressInterval);

                        const elapsed = Date.now() - startTime;
                        if (r !== 0) {
                            this.logger.error(`pre-flight failed after ${elapsed}ms (exit ${r})`);
                            vscode.window.showWarningMessage(
                                `simple_model: pre-flight failed (exit ${r}, ${elapsed}ms)`,
                                'Retry',
                                'Skip'
                            ).then(action => {
                                if (action === 'Retry') {
                                    this.run(reason);
                                }
                            });
                        } else {
                            this.logger.info(`pre-flight completed successfully in ${elapsed}ms`);
                            progress.report({ message: 'done!', increment: 100 });
                        }
                    } catch (err) {
                        clearInterval(progressInterval);
                        const elapsed = Date.now() - startTime;

                        if (token.isCancellationRequested) {
                            this.logger.info(`pre-flight cancelled after ${elapsed}ms`);
                            vscode.window.showInformationMessage('simple_model: pre-flight cancelled');
                        } else {
                            this.logger.error(`pre-flight error after ${elapsed}ms: ${(err as Error).message}`);
                            vscode.window.showErrorMessage(
                                `simple_model: pre-flight error — ${(err as Error).message}`,
                                'Retry'
                            ).then(action => {
                                if (action === 'Retry') {
                                    this.run(reason);
                                }
                            });
                        }
                    }
                }
            );
        } finally {
            this.running = false;
            this.abortController = null;
        }
    }

    /**
     * Cancel the current pre-flight if running.
     */
    cancel(): void {
        if (this.running && this.abortController) {
            this.logger.info('pre-flight: cancelling...');
            this.abortController.abort();
        }
    }

    /**
     * Check if pre-flight is currently running.
     */
    get isRunning(): boolean {
        return this.running;
    }

    get lastRunReason(): string {
        return this.lastReason;
    }
}
