// src/commands/statusReport.ts — open the .ai/context.json + dev_queue.json
import * as vscode from 'vscode';
import * as fs from 'fs';
import { CMD } from '../cli/commandIds';
import { readJsonSafeAsync } from '../util/json';
import type { DevQueue } from '../types/devQueue';
import type { CommandDeps } from './index';

export function registerStatusReport(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.statusReport, async () => {
        // Auto-preflight before reporting status
        await deps.preflight.run('status report requested');

        const queue = await readJsonSafeAsync<DevQueue>(deps.paths.devQueueFile);
        if (!queue) {
            vscode.window.showWarningMessage('simple_model: dev_queue.json missing — run "Run Pre-flight"');
            return;
        }

        const totals = queue.waves.reduce(
            (acc, w) => {
                for (const t of w.todos) {
                    acc.total++;
                    if (t.status === 'done') acc.done++;
                    else if (t.status === 'in_progress') acc.inProgress++;
                    else acc.pending++;
                }
                return acc;
            },
            { total: 0, done: 0, inProgress: 0, pending: 0 }
        );

        const md = renderMarkdown(queue, totals);
        const panel = vscode.window.createWebviewPanel(
            'simple_model.status',
            'simple_model: status',
            vscode.ViewColumn.One,
            { enableScripts: false }
        );
        panel.webview.html = wrapHtml(md);
        deps.logger.info(`status report: ${totals.pending} pending, ${totals.inProgress} in progress, ${totals.done} done`);
    }));
}

function renderMarkdown(q: DevQueue, totals: { total: number; done: number; inProgress: number; pending: number }): string {
    const lines: string[] = [];
    lines.push(`# simple_model — project status`);
    lines.push(``);
    lines.push(`**Totals:** ${totals.total} todos · ${totals.pending} pending · ${totals.inProgress} in progress · ${totals.done} done`);
    lines.push(`**Waves:** ${q.waves.length}`);
    lines.push(``);

    for (const w of q.waves) {
        const done = w.todos.filter(t => t.status === 'done').length;
        const pct = w.todos.length > 0 ? Math.round(done * 100 / w.todos.length) : 0;
        lines.push(`## Wave ${w.wave} — ${done}/${w.todos.length} (${pct}%)`);
        for (const t of w.todos) {
            const icon = t.status === 'done' ? '[x]' : t.status === 'in_progress' ? '[~]' : '[ ]';
            const prio = t.priority ? ` *(${t.priority})*` : '';
            lines.push(`- ${icon} \`${t.id}\`${prio} — ${t.task}  (${t.module}/${t.component})`);
        }
        lines.push(``);
    }
    return lines.join('\n');
}

function wrapHtml(md: string): string {
    const safe = md
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    // Convert **bold** and *italic* manually (no markdown lib needed)
    const html = safe
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>\n?)+/g, '<ul>\n$&</ul>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\n\n/g, '</p><p>');
    return `<!DOCTYPE html><html><head><style>
        body { font-family: -apple-system, sans-serif; padding: 24px; max-width: 800px; margin: auto; color: #e0e0e0; background: #001f5c; }
        h1 { border-bottom: 2px solid #5fd7ff; padding-bottom: 8px; }
        h2 { color: #5fd7ff; margin-top: 32px; }
        code { background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 3px; }
        li { margin: 4px 0; }
        ul { padding-left: 24px; }
    </style></head><body><p>${html}</p></body></html>`;
}