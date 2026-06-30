// src/types/bootstrapResult.ts — envelope returned by BootstrapCli

export interface BootstrapSuccess<T = unknown> {
    ok: true;
    exitCode: number;            // always 0
    data: T;                     // parsed JSON (if --json) or raw string
    stdout: string;              // always raw text for OutputChannel
    stderr: string;
    durationMs: number;
}

export interface BootstrapFailure {
    ok: false;
    exitCode: number;
    stdout: string;
    stderr: string;
    durationMs: number;
    errorMessage: string;        // friendly summary
}

export type BootstrapResult<T = unknown> = BootstrapSuccess<T> | BootstrapFailure;

export function isSuccess<T>(r: BootstrapResult<T>): r is BootstrapSuccess<T> {
    return r.ok;
}

export function isFailure<T>(r: BootstrapResult<T>): r is BootstrapFailure {
    return !r.ok;
}