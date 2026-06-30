// src/cli/bootstrapCli.ts — single spawn layer for bootstrap.sh
//
// Every simple_model command goes through here. The CLI:
//   - spawns `bootstrap.sh` with cwd = structRoot
//   - sets FORCE_COLOR=0 to disable ANSI in logs
//   - captures stdout (parsed as JSON if --json is supported) and stderr
//   - applies a timeout (kills the process if it hangs)
//   - returns a typed BootstrapResult
//
// We never spawn `generators/*.sh` directly — bootstrap.sh is the only entry.

import { spawn, ChildProcess } from 'child_process';
import type { Logger } from '../util/logger';
import type { BootstrapResult } from '../types/bootstrapResult';

export interface BootstrapCliOptions {
    bootstrapPath: string;
    cwd: string;
    outputDir: string;
    timeoutMs: number;
    logger: Logger;
}

export interface RunOptions {
    /** Arguments passed to bootstrap.sh (do NOT include bootstrap.sh itself). */
    args: string[];
    /** If true, force `--json` flag. Bootstrap will emit JSON to stdout. */
    json?: boolean;
    /** Parsing function: from raw stdout string → typed T. Default: identity. */
    parse?: (raw: string) => unknown;
    /** Override timeout for this specific call. */
    timeoutMs?: number;
}

const JSON_FLAG = '--json';

export class BootstrapError extends Error {
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    constructor(exitCode: number, stdout: string, stderr: string, msg?: string) {
        super(msg ?? `bootstrap.sh exited with code ${exitCode}`);
        this.exitCode = exitCode;
        this.stdout = stdout;
        this.stderr = stderr;
        this.name = 'BootstrapError';
    }
}

export class BootstrapCli {
    constructor(private readonly opts: BootstrapCliOptions) {}

    /**
     * Spawn bootstrap.sh with given args. Returns a typed result.
     * On non-zero exit, returns a BootstrapFailure (does NOT throw) so the
     * caller can decide whether to surface an error notification or just
     * print stdout/stderr.
     */
    async run<T = unknown>(options: RunOptions): Promise<BootstrapResult<T>> {
        const { args, json = true, parse, timeoutMs } = options;
        const fullArgs = [...args];
        if (json && !fullArgs.includes(JSON_FLAG)) fullArgs.push(JSON_FLAG);

        const start = Date.now();
        const child = this.spawn(fullArgs);
        const { stdout, stderr } = await this.collect(child, timeoutMs ?? this.opts.timeoutMs);
        const durationMs = Date.now() - start;

        if (child.exitCode !== 0) {
            const friendly = this.friendlyError(child.exitCode ?? -1, stderr || stdout);
            this.opts.logger.error(`bootstrap ${fullArgs.join(' ')} → exit ${child.exitCode} (${durationMs}ms): ${friendly}`);
            return {
                ok: false,
                exitCode: child.exitCode ?? -1,
                stdout,
                stderr,
                durationMs,
                errorMessage: friendly,
            };
        }

        let data: T;
        try {
            const raw = stdout.trim();
            data = (parse ? parse(raw) : (json ? JSON.parse(raw) : raw)) as T;
        } catch (e) {
            this.opts.logger.warn(`bootstrap ${fullArgs.join(' ')} → JSON parse failed: ${(e as Error).message}`);
            data = stdout as unknown as T;
        }

        this.opts.logger.debug(`bootstrap ${fullArgs.join(' ')} → exit 0 (${durationMs}ms)`);
        return { ok: true, exitCode: 0, data, stdout, stderr, durationMs };
    }

    /**
     * Spawn bootstrap.sh and stream stdout to the OutputChannel.
     * Used by `planGenerate` and other text-heavy commands.
     * Returns the exit code only.
     */
    async runStreaming(options: { args: string[] }): Promise<number> {
        const args = options.args;
        const child = this.spawn(args);
        const channel = this.opts.logger.channel;
        channel.show(true);
        await new Promise<void>((resolve) => {
            child.stdout?.on('data', (chunk: Buffer) => channel.append(chunk.toString()));
            child.stderr?.on('data', (chunk: Buffer) => channel.append(chunk.toString()));
            child.on('close', () => resolve());
        });
        return child.exitCode ?? -1;
    }

    private spawn(args: string[]): ChildProcess & { exitCode: number | null } {
        const child = spawn('bash', [this.opts.bootstrapPath, ...args], {
            cwd: this.opts.cwd,
            env: { ...process.env, FORCE_COLOR: '0', NO_ANIM: '1' },
            stdio: ['ignore', 'pipe', 'pipe'],
        }) as ChildProcess & { exitCode: number | null };
        return child;
    }

    private collect(child: ChildProcess & { exitCode: number | null }, timeoutMs: number): Promise<{ stdout: string; stderr: string }> {
        return new Promise((resolve, reject) => {
            const stdoutBufs: Buffer[] = [];
            const stderrBufs: Buffer[] = [];
            child.stdout?.on('data', (b: Buffer) => stdoutBufs.push(b));
            child.stderr?.on('data', (b: Buffer) => stderrBufs.push(b));

            let timedOut = false;
            const timer = setTimeout(() => {
                timedOut = true;
                this.opts.logger.warn(`bootstrap timeout (${timeoutMs}ms) — killing`);
                child.kill('SIGTERM');
                setTimeout(() => child.kill('SIGKILL'), 2000);
            }, timeoutMs);

            child.on('close', () => {
                clearTimeout(timer);
                if (timedOut) {
                    reject(new Error(`bootstrap.sh timed out after ${timeoutMs}ms`));
                } else {
                    resolve({
                        stdout: Buffer.concat(stdoutBufs).toString('utf8'),
                        stderr: Buffer.concat(stderrBufs).toString('utf8'),
                    });
                }
            });
            child.on('error', (err) => {
                clearTimeout(timer);
                reject(err);
            });
        });
    }

    private friendlyError(exitCode: number, stderr: string): string {
        // Map known exit codes to friendlier messages
        const lines = stderr.split('\n').filter(l => l.trim()).slice(0, 3);
        const tail = lines.join(' | ') || '(no stderr)';
        switch (exitCode) {
            case 2: return `Bootstrap CLI error: ${tail}`;
            case 3: return `Missing dependency (jq?): ${tail}`;
            case 4: return `Rule file missing: ${tail}`;
            case 64: return `Bootstrap usage error: ${tail}`;
            default: return `bootstrap.sh exit ${exitCode}: ${tail}`;
        }
    }
}