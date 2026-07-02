// src/views/canvas/canvasLayoutStore.ts
//
// Persists user-arranged node positions for the Live Canvas.
// Layout is stored in .bootstrap/canvas-layout.json as a simple
// { [nodeId]: { x, y } } map.

import * as fs from 'fs';
import * as path from 'path';
import type { ResolvedPaths } from '../../cli/paths';
import { readJsonSafe } from '../../util/json';

export interface NodePosition {
    x: number;
    y: number;
}

export interface CanvasLayout {
    [nodeId: string]: NodePosition;
}

export class CanvasLayoutStore {
    private readonly layoutPath: string;

    constructor(private readonly paths: ResolvedPaths) {
        this.layoutPath = path.join(paths.bootstrapDir, 'canvas-layout.json');
    }

    load(): CanvasLayout {
        return readJsonSafe<CanvasLayout>(this.layoutPath) ?? {};
    }

    save(layout: CanvasLayout): void {
        try {
            const dir = path.dirname(this.layoutPath);
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
            fs.writeFileSync(this.layoutPath, JSON.stringify(layout, null, 2), 'utf8');
        } catch {
            // Silently fail — layout persistence is non-critical
        }
    }

    /** Merge new positions into existing layout (preserves positions for nodes not in `updates`). */
    merge(updates: CanvasLayout): CanvasLayout {
        const existing = this.load();
        const merged = { ...existing, ...updates };
        this.save(merged);
        return merged;
    }
}
