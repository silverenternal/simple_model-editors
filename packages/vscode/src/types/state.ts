// src/types/state.ts — mirror specs/state.json
export interface GitSnapshot {
    head_sha?: string;
    branch?: string;
    is_clean?: boolean;
    remote_url?: string;
}

export interface RunInfo {
    at: string;
    version?: string;
    command?: string;
    argv?: string[];
    exit_code?: number;
    duration_ms?: number;
    user?: string;
    git?: GitSnapshot;
}

export interface SourceEntry {
    path: string;
    sha256?: string;
}

export interface OutputEntry {
    path: string;
    size?: number;
}

export interface State {
    schema_version: string;
    last_run?: RunInfo;
    struct_hash?: string;
    struct_hash_history?: Array<{ at: string; from: string; to: string }>;
    sources?: Record<string, SourceEntry>;
    targets?: string[];
    outputs?: OutputEntry[];
}