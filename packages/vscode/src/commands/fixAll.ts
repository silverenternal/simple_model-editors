// src/commands/fixAll.ts — `simple_model.fixAll`
//
// Wraps `--fix` with a mandatory modal confirmation. `--fix` mutates
// struct.json (and writes a backup next to it like
// `struct.json.fix-backup-YYYYMMDDTHHMMSSZ`), so we refuse to run it
// without an explicit YES from the user.
//
// Pipeline (driven by bootstrap.sh):
//   1. check.sh --mode lint --fix
//   2. check.sh --mode drift --fix
// Each may write a backup. We grep the captured stdout for backup paths
// and surface them so the user can `cat` or diff them.

import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import type { CommandDeps } from './index';

export function registerFixAll(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.fixAll, async () => {
        const confirm = await vscode.window.showWarningMessage(
            'simple_model: --fix will MUTATE struct.json (a backup is written next to it). Proceed?',
            { modal: true },
            'Run --fix',
        );
        if (confirm !== 'Run --fix') return;

        const ch = deps.logger.channel;
        ch.appendLine('=== simple_model --fix (auto-repair) ===');

        // Use run() (not runStreaming) so we capture stdout for backup
        // path extraction. The wrapper inserts --json unconditionally
        // for this layer, but --fix ignores --json anyway (it just runs
        // check.sh sub-tools that emit plain text). To get raw stdout we
        // pass json:false explicitly.
        const result = await deps.cli.run({
            args: ['--fix'],
            json: false,
            parse: (raw) => raw,
        });

        if (result.stdout) ch.append(result.stdout);
        if (result.stderr) ch.append(result.stderr);

        deps.statusBar.update();
        deps.tree.refresh();

        if (!result.ok) {
            vscode.window.showErrorMessage(
                `simple_model: --fix failed — ${result.errorMessage}`,
            );
            return;
        }

        // Grep the buffered stdout for backup file paths. The generator
        // emits lines like: [BACKUP] struct.json.fix-backup-20260630T093859Z
        const combined = (result.stdout ?? '') + '\n' + (result.stderr ?? '');
        const backups = extractBackupPaths(combined);
        const msg = backups.length > 0
            ? `simple_model: --fix done — ${backups.length} backup(s) written: ${backups.join(', ')}`
            : 'simple_model: --fix done (no backups needed — nothing changed)';
        vscode.window.showInformationMessage(msg, 'Reveal first backup').then((choice) => {
            if (choice === 'Reveal first backup') {
                revealFirstBackup(backups, deps.paths.workspaceRoot);
            }
        });
    }));
}

const BACKUP_PATTERN = /\[(?:BACKUP|backup)\]\s*(\S+\.json(?:\.fix-backup-\S+)?)/g;

function extractBackupPaths(text: string): string[] {
    const out: string[] = [];
    BACKUP_PATTERN.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = BACKUP_PATTERN.exec(text)) !== null) {
        out.push(m[1]);
    }
    return Array.from(new Set(out));
}

async function revealFirstBackup(backups: string[], workspaceRoot: string): Promise<void> {
    if (backups.length === 0) return;
    const first = backups[0];
    const abs = first.startsWith('/') ? first : `${workspaceRoot}/${first}`;
    try {
        await vscode.window.showTextDocument(vscode.Uri.file(abs), { preview: true });
    } catch {
        // ignore — text document may not exist anymore
    }
}
