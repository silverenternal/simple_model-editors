// src/views/celebration/celebrationManager.ts
//
// Wave Complete Celebration:
// - Detects wave completion from dev_queue.json changes
// - Emits ActionEvent for wave_update (consumed by sidebar panel)
// - No status bar flash, no WebView animation (forbidden by spec)

import * as vscode from 'vscode';
import * as fs from 'fs';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import { readJsonSafe } from '../../util/json';
import type { DevQueue, Wave } from '../../types/lifecycle';
import type { ActionEvent, WaveUpdatePayload } from '../../types/uiContract';

interface WaveState {
    wave: number;
    done: number;
    total: number;
    completed: boolean;
}

export class CelebrationManager implements vscode.Disposable {
    private waveStates: Map<number, WaveState> = new Map();
    private watcher: fs.FSWatcher | undefined;
    private debounceTimer: ReturnType<typeof setTimeout> | undefined;
    private readonly _onWaveComplete = new vscode.EventEmitter<ActionEvent>();
    readonly onWaveComplete = this._onWaveComplete.event;

    constructor(
        private readonly paths: ResolvedPaths,
        private readonly logger: Logger,
    ) {}

    start(): void {
        this.syncWaveStates();

        this.watcher = fs.watch(this.paths.devQueueFile, () => {
            if (this.debounceTimer) clearTimeout(this.debounceTimer);
            this.debounceTimer = setTimeout(() => this.checkForCompletions(), 300);
        });
    }

    stop(): void {
        if (this.watcher) {
            this.watcher.close();
            this.watcher = undefined;
        }
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
        }
    }

    dispose(): void {
        this.stop();
        this._onWaveComplete.dispose();
    }

    private syncWaveStates(): void {
        const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
        if (!queue?.waves) return;

        for (const wave of queue.waves) {
            const done = wave.todos.filter(t => t.status === 'done').length;
            const total = wave.todos.length;

            this.waveStates.set(wave.wave, {
                wave: wave.wave,
                done,
                total,
                completed: done === total && total > 0,
            });
        }
    }

    private checkForCompletions(): void {
        const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
        if (!queue?.waves) return;

        for (const wave of queue.waves) {
            const done = wave.todos.filter(t => t.status === 'done').length;
            const total = wave.todos.length;
            const prev = this.waveStates.get(wave.wave);
            const nowComplete = done === total && total > 0;

            if (nowComplete && prev && !prev.completed) {
                this.celebrateWave(wave, done);
            }

            this.waveStates.set(wave.wave, {
                wave: wave.wave,
                done,
                total,
                completed: nowComplete,
            });
        }
    }

    private celebrateWave(wave: Wave, doneCount: number): void {
        this.logger.info(`Wave ${wave.wave} COMPLETE: ${doneCount} todos done`);

        // Emit structured ActionEvent (consumed by sidebar panel)
        const payload: WaveUpdatePayload = {
            wave: wave.wave,
            status: 'done',
            progress_ratio: 1.0,
        };
        this._onWaveComplete.fire({ type: 'wave_update', payload });
    }
}
