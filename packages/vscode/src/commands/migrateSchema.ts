// src/commands/migrateSchema.ts — `simple_model.migrateSchema`
//
// Two-phase migrate:
//   1. `--migrate <from> <to> --dry-run`  → preview only, never mutates
//   2. After user confirms: re-run without `--dry-run`
//
// Migration produces a struct.json diff. We render the preview in a
// side-by-side WebView so the user can eyeball it.

import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import { readJsonSafeAsync } from '../util/json';
import type { CommandDeps } from './index';

interface MigratePreview {
    from?: string;
    to?: string;
    changes?: Array<{ path: string; before?: unknown; after?: unknown; kind?: string }>;
    summary?: {
        added?: number;
        removed?: number;
        modified?: number;
    };
}

export function registerMigrateSchema(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.migrateSchema, async () => {
        const from = await vscode.window.showInputBox({
            placeHolder: 'Source schema version (e.g. 3.0)',
            prompt: 'simple_model: migrate FROM which schema version?',
        });
        if (!from) return;

        const to = await vscode.window.showInputBox({
            placeHolder: 'Target schema version (e.g. 3.1)',
            prompt: 'simple_model: migrate TO which schema version?',
        });
        if (!to) return;

        // ---------- Phase 1: dry run ----------
        const dry = await deps.cli.run<MigratePreview>({
            args: ['--migrate', from, to, '--dry-run'],
            parse: (raw) => {
                try {
                    return JSON.parse(raw) as MigratePreview;
                } catch {
                    return { changes: [] };
                }
            },
        });

        if (isFailure(dry)) {
            vscode.window.showErrorMessage(
                `simple_model: --migrate dry-run failed — ${dry.errorMessage}`,
            );
            return;
        }

        const preview = dry.data;
        const summary = preview.summary ?? { added: 0, modified: 0, removed: 0 };
        const changeCount = (summary.added ?? 0) + (summary.modified ?? 0) + (summary.removed ?? 0);

        if (changeCount === 0) {
            vscode.window.showInformationMessage(
                `simple_model: schema ${from} → ${to} requires no changes. Done.`,
            );
            return;
        }

        // ---------- Phase 2: render preview, ask, then apply ----------
        showDiff(deps, from, to, preview);

        const answer = await vscode.window.showWarningMessage(
            `simple_model: migrate ${from} → ${to} — ${changeCount} changes will be applied to struct.json. Proceed?`,
            { modal: true },
            'Apply migration',
        );
        if (answer !== 'Apply migration') return;

        // ---------- Phase 3: real migration (no --dry-run) ----------
        const apply = await deps.cli.run<MigratePreview>({
            args: ['--migrate', from, to],
            parse: (raw) => {
                try {
                    return JSON.parse(raw) as MigratePreview;
                } catch {
                    return { changes: [] };
                }
            },
        });

        if (isFailure(apply)) {
            vscode.window.showErrorMessage(
                `simple_model: migrate failed — ${apply.errorMessage}`,
            );
            return;
        }

        vscode.window.showInformationMessage(
            `simple_model: migrated ${from} → ${to} (${changeCount} change(s) applied)`,
        );
        deps.tree.refresh();
        deps.dashboard.update();

        // Touch validator caches by re-reading struct.json. We ignore the
        // result — the validator re-runs on the next save/change anyway.
        void readJsonSafeAsync(deps.paths.structFile);
    }));
}

/**
 * Render a side-by-side diff HTML panel showing before/after for each
 * changed path in struct.json. Columns: path · before · after.
 */
function showDiff(
    deps: CommandDeps,
    from: string,
    to: string,
    preview: MigratePreview,
): void {
    const changes = preview.changes ?? [];
    const rows = changes
        .map((c) => {
            const before = JSON.stringify(c.before, null, 2) ?? '';
            const after = JSON.stringify(c.after, null, 2) ?? '';
            return `<tr>
                <td class="path"><code>${escapeHtml(c.path)}</code><br/><small>${escapeHtml(c.kind ?? '')}</small></td>
                <td class="cell before"><pre>${escapeHtml(before)}</pre></td>
                <td class="cell after"><pre>${escapeHtml(after)}</pre></td>
            </tr>`;
        })
        .join('\n');

    const summary = preview.summary ?? {};
    const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"/><style>
  body { font-family: -apple-system, sans-serif; background: #001f5c; color: #e0e0e0; padding: 16px; }
  h1 { color: #5fd7ff; border-bottom: 2px solid #5fd7ff; padding-bottom: 6px; }
  .meta { color: #aaa; font-size: 12px; margin-bottom: 16px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid rgba(255,255,255,0.15); padding: 6px; vertical-align: top; }
  th { background: rgba(255,255,255,0.05); text-align: left; }
  .path { width: 22%; }
  .cell { width: 39%; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 0; }
  .before { background: rgba(255,0,0,0.06); }
  .after { background: rgba(0,255,128,0.06); }
  code { background: rgba(255,255,255,0.1); padding: 1px 4px; border-radius: 3px; }
  .empty { padding: 24px; text-align: center; color: #888; }
</style></head><body>
<h1>Migration preview: ${escapeHtml(from)} → ${escapeHtml(to)}</h1>
<div class="meta">
  Added: ${summary.added ?? 0} · Modified: ${summary.modified ?? 0} · Removed: ${summary.removed ?? 0}
</div>
${changes.length === 0
    ? '<div class="empty">No changes — schema is already current.</div>'
    : `<table><thead><tr><th>Path</th><th>Before</th><th>After</th></tr></thead><tbody>${rows}</tbody></table>`}
</body></html>`;

    const panel = vscode.window.createWebviewPanel(
        'simple_model.migrate.preview',
        `Migration: ${from} → ${to}`,
        vscode.ViewColumn.One,
        { enableScripts: false },
    );
    panel.webview.html = html;
    void deps; // parameter reserved for future expansions (log to channel)
}

function escapeHtml(raw: string): string {
    return raw
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
