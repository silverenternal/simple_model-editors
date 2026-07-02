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

import { spawn, ChildProcess, execSync } from 'child_process';
import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import type { Logger } from '../util/logger';
import type { BootstrapResult } from '../types/bootstrapResult';

export interface BootstrapCliOptions {
    bootstrapPath: string;
    cwd: string;
    outputDir: string;
    timeoutMs: number;
    bashPath?: string;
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
    private bashPath: string;

    constructor(private readonly opts: BootstrapCliOptions) {
        this.bashPath = this.findBash();
        this.opts.logger.info(`bootstrap: using bash at ${this.bashPath}`);
    }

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
        const startTime = Date.now();

        this.opts.logger.info(`bootstrap streaming: starting with args [${args.join(', ')}]`);
        this.opts.logger.info(`bootstrap streaming: cwd=${this.opts.cwd}`);
        this.opts.logger.info(`bootstrap streaming: timeout=${this.opts.timeoutMs}ms`);

        const child = this.spawn(args);
        const channel = this.opts.logger.channel;
        channel.show(true);

        // Log progress periodically
        const progressTimer = setInterval(() => {
            const elapsed = Date.now() - startTime;
            this.opts.logger.debug(`bootstrap streaming: running for ${elapsed}ms...`);
        }, 5000);

        await new Promise<void>((resolve) => {
            child.stdout?.on('data', (chunk: Buffer) => {
                const text = chunk.toString();
                channel.append(text);
                // Log each line for debugging
                const lines = text.split('\n').filter(l => l.trim());
                if (lines.length > 0) {
                    this.opts.logger.debug(`bootstrap stdout: ${lines[lines.length - 1].substring(0, 100)}`);
                }
            });
            child.stderr?.on('data', (chunk: Buffer) => {
                const text = chunk.toString();
                channel.append(text);
                this.opts.logger.debug(`bootstrap stderr: ${text.substring(0, 100)}`);
            });
            child.on('close', (code) => {
                clearInterval(progressTimer);
                const elapsed = Date.now() - startTime;
                this.opts.logger.info(`bootstrap streaming: completed in ${elapsed}ms with exit code ${code}`);
                resolve();
            });
            child.on('error', (err) => {
                clearInterval(progressTimer);
                const elapsed = Date.now() - startTime;
                this.opts.logger.error(`bootstrap streaming: error after ${elapsed}ms: ${err.message}`);
                resolve();
            });
        });

        return child.exitCode ?? -1;
    }

    /**
     * Find bash executable, handling Windows specifically.
     */
    private findBash(): string {
        // Use user-configured bash path if provided
        if (this.opts.bashPath) {
            this.opts.logger.info(`bootstrap: using configured bash path: ${this.opts.bashPath}`);
            if (fs.existsSync(this.opts.bashPath)) {
                return this.opts.bashPath;
            }
            this.opts.logger.warn(`configured bash path not found: ${this.opts.bashPath}`);
        }

        const isWindows = os.platform() === 'win32';

        if (!isWindows) {
            // On Unix-like systems, bash is usually in PATH
            return 'bash';
        }

        // On Windows, try to find Git Bash or WSL bash
        const candidates = [
            // Git Bash (most common on Windows)
            'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
            'C:\\Program Files (x86)\\Git\\usr\\bin\\bash.exe',
            // WSL bash
            'C:\\Windows\\System32\\bash.exe',
            // Git for Windows (alternative location)
            process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'usr', 'bin', 'bash.exe') : '',
        ].filter(Boolean);

        // Check each candidate
        for (const candidate of candidates) {
            if (fs.existsSync(candidate)) {
                return candidate;
            }
        }

        // Try to find in PATH using 'where' command
        try {
            const result = execSync('where bash', { encoding: 'utf8', timeout: 5000 });
            const lines = result.split('\n').filter(l => l.trim());
            if (lines.length > 0) {
                return lines[0].trim();
            }
        } catch {
            // Ignore error
        }

        // Fallback to 'bash' and hope it's in PATH
        this.opts.logger.warn('bash not found in common locations, falling back to "bash" in PATH');
        return 'bash';
    }

    private spawn(args: string[], bootstrapPath?: string): ChildProcess & { exitCode: number | null } {
        const isWin = os.platform() === 'win32';
        const script = bootstrapPath || this.opts.bootstrapPath;

        // On Windows, ensure bash directory is in PATH
        const env: Record<string, string | undefined> = { ...process.env, FORCE_COLOR: '0', NO_ANIM: '1' };

        if (isWin && this.bashPath) {
            const bashDir = path.dirname(this.bashPath);
            // Add bash directory and common tool paths to PATH
            const extraPaths = [
                bashDir,
                // Scoop shims (jq, etc.)
                process.env.USERPROFILE ? `${process.env.USERPROFILE}\\scoop\\shims` : '',
                // Git usr/bin (bash utilities)
                bashDir.replace('\\bin', '\\usr\\bin'),
                bashDir.replace('\\usr\\bin', '\\cmd'),
            ].filter(p => p && !env.PATH?.includes(p));
            env.PATH = `${extraPaths.join(';')};${env.PATH}`;
            this.opts.logger.debug(`spawn: added ${extraPaths.length} paths to PATH`);
        }

        // On Windows with shell: true, we need to quote paths with spaces
        const bashCmd = isWin ? `"${this.bashPath}"` : this.bashPath;
        const scriptPath = isWin ? `"${script}"` : script;

        // Build the full command for shell mode
        const fullArgs = [scriptPath, ...args];

        this.opts.logger.debug(`spawn: bash=${bashCmd}, args=${fullArgs.join(' ')}`);

        const child = spawn(bashCmd, fullArgs, {
            cwd: this.opts.cwd,
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
            shell: true,
        }) as ChildProcess & { exitCode: number | null };

        child.on('error', (err) => {
            this.opts.logger.error(`spawn error: ${err.message}`);
        });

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

        // Special handling for Windows bash not found
        if (os.platform() === 'win32' && (exitCode === -4058 || stderr.includes('ENOENT'))) {
            return `bash not found on Windows. Please install Git for Windows (https://git-scm.com) or ensure bash is in your PATH. Searched: ${this.bashPath}`;
        }

        // Special handling for /proc/fd errors on Windows (process substitution)
        if (os.platform() === 'win32' && stderr.includes('/proc/') && stderr.includes('No such file')) {
            return `Windows limitation: bash process substitution (<(...)) not supported. ` +
                   `This is a known issue with simple_model on Windows. ` +
                   `Consider using WSL (Windows Subsystem for Linux) for full compatibility.`;
        }

        switch (exitCode) {
            case 2: return `Bootstrap CLI error: ${tail}`;
            case 3: return `Missing dependency (jq?): ${tail}`;
            case 4: return `Rule file missing: ${tail}`;
            case 64: return `Bootstrap usage error: ${tail}`;
            default: return `bootstrap.sh exit ${exitCode}: ${tail}`;
        }
    }
}