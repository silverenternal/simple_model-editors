// src/util/json.ts — safe JSON parse + path helpers
import * as fs from 'fs';

export function readJsonSafe<T = unknown>(path: string): T | null {
    try {
        const raw = fs.readFileSync(path, 'utf8');
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
}

export function readJsonSafeAsync<T = unknown>(path: string): Promise<T | null> {
    return fs.promises.readFile(path, 'utf8')
        .then(raw => JSON.parse(raw) as T)
        .catch(() => null);
}

/** Compute sha256 hex of a file. */
export function sha256File(path: string): string {
    const crypto = require('crypto') as typeof import('crypto');
    const hash = crypto.createHash('sha256');
    hash.update(fs.readFileSync(path));
    return hash.digest('hex');
}