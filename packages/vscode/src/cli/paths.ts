// src/cli/paths.ts — resolve all path strings used by the extension
import * as fs from 'fs';
import * as path from 'path';
import type { SimpleModelSettings } from '../util/settings';

export interface ResolvedPaths {
    workspaceRoot: string;
    structFile: string;          // undefined sentinel: empty string if missing
    structSchemaFile: string;
    bootstrapFile: string;
    outputDir: string;
    devQueueFile: string;
    devQueueMdFile: string;
    agentsMdFile: string;
    contextFile: string;
    stateFile: string;
    aiDir: string;
    bootstrapDir: string;
}

function fileExists(p: string): boolean {
    try {
        return fs.existsSync(p) && fs.statSync(p).isFile();
    } catch {
        return false;
    }
}

function dirExists(p: string): boolean {
    try {
        return fs.existsSync(p) && fs.statSync(p).isDirectory();
    } catch {
        return false;
    }
}

/**
 * Resolve every path the extension uses. If struct.json doesn't exist
 * in the workspace, returns an empty structFile to signal "no project".
 */
export function resolvePaths(settings: SimpleModelSettings): ResolvedPaths {
    const workspaceRoot = path.dirname(settings.structPath);
    const outputDir = settings.outputDir;
    const aiDir = path.join(outputDir, '.ai');
    const bootstrapDir = path.join(outputDir, '.bootstrap');

    return {
        workspaceRoot,
        structFile: fileExists(settings.structPath) ? settings.structPath : '',
        structSchemaFile: settings.structSchemaPath,
        bootstrapFile: settings.bootstrapPath,
        outputDir,
        devQueueFile: path.join(aiDir, 'dev_queue.json'),
        devQueueMdFile: path.join(aiDir, 'dev_queue.md'),
        agentsMdFile: path.join(outputDir, 'AGENTS.md'),
        contextFile: path.join(aiDir, 'context.json'),
        stateFile: path.join(bootstrapDir, 'state.json'),
        aiDir,
        bootstrapDir,
    };
}