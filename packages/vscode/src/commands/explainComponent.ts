// src/commands/explainComponent.ts
import * as vscode from 'vscode';
import { CMD } from '../cli/commandIds';
import { isFailure } from '../types/bootstrapResult';
import type { ExplainOutput } from '../types/explain';
import { readJsonSafeAsync } from '../util/json';
import type { CommandDeps } from './index';

export function registerExplainComponent(ctx: vscode.ExtensionContext, deps: CommandDeps): void {
    ctx.subscriptions.push(vscode.commands.registerCommand(CMD.explainComponent, async (uri?: vscode.Uri, componentFromTree?: string) => {
        let component = componentFromTree;
        if (!component) {
            component = await vscode.window.showInputBox({
                placeHolder: 'Component name (PascalCase, e.g. DataLoader)',
                prompt: 'simple_model: explain which component?',
            }) ?? undefined;
        }
        if (!component) return;

        const r = await deps.cli.run<ExplainOutput>({
            args: ['--explain', component],
            parse: (raw) => {
                // --explain without --json outputs Markdown; with --json outputs JSON.
                // Try JSON first; fall back to markdown wrapper.
                try {
                    return JSON.parse(raw) as ExplainOutput;
                } catch {
                    return { component: { component, module: '', description: raw } } as ExplainOutput;
                }
            },
        });

        if (isFailure(r)) {
            vscode.window.showErrorMessage(`simple_model: explain failed — ${r.errorMessage}`);
            return;
        }

        // Re-spawn with --json for machine-readable payload
        const jsonResult = await deps.cli.run<ExplainOutput>({
            args: ['--explain-json', component],
            parse: (raw) => {
                try {
                    return JSON.parse(raw) as ExplainOutput;
                } catch {
                    return r.data;
                }
            },
        });

        const data = jsonResult.ok ? jsonResult.data : r.data;
        showExplainPanel(component, data);
    }));
}

function showExplainPanel(component: string, data: ExplainOutput): void {
    const c = data.component;
    const lines: string[] = [];
    lines.push(`# ${c.component}`);
    if (c.module) lines.push(`*module: \`${c.module}\`*`);
    if (c.description) lines.push(``), lines.push(c.description);
    lines.push(``);

    if (c.interface?.exports?.length) {
        lines.push(`## exports`);
        for (const e of c.interface.exports) lines.push(`- \`${e.name}\``);
        lines.push(``);
    }
    if (c.interface?.imports?.length) {
        lines.push(`## imports`);
        for (const i of c.interface.imports) lines.push(`- \`${i.name}\` (module: ${i.module})`);
        lines.push(``);
    }
    if (c.interface?.callable_methods?.length) {
        lines.push(`## methods`);
        for (const m of c.interface.callable_methods) {
            lines.push(`- \`${m.signature ?? m.name}\`${m.required === false ? ' *(optional)*' : ''}`);
        }
        lines.push(``);
    }
    if (c.relations) {
        const r = c.relations;
        lines.push(`## relations`);
        if (r.wave !== undefined) lines.push(`- wave: ${r.wave}`);
        if (r.critical_path !== undefined) lines.push(`- critical path: ${r.critical_path}`);
        if (r.fan_in !== undefined) lines.push(`- fan_in: ${r.fan_in}`);
        if (r.fan_out !== undefined) lines.push(`- fan_out: ${r.fan_out}`);
        lines.push(``);
    }
    if (c.interface?.todos) {
        if (c.interface.todos.pending?.length) {
            lines.push(`## pending todos (${c.interface.todos.pending.length})`);
            for (const t of c.interface.todos.pending) {
                lines.push(`- [${t.priority}] \`${t.id}\` — ${t.task}`);
            }
            lines.push(``);
        }
        if (c.interface.todos.done?.length) {
            lines.push(`## done todos (${c.interface.todos.done.length})`);
            for (const t of c.interface.todos.done) {
                lines.push(`- \`${t.id}\` — ${t.task}`);
            }
            lines.push(``);
        }
    }

    const md = lines.join('\n');
    const safe = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = safe
        .replace(/^# (.+)$/gm, '<h1>$1</h1>')
        .replace(/^## (.+)$/gm, '<h2>$1</h2>')
        .replace(/^- (.+)$/gm, '<li>$1</li>')
        .replace(/(<li>.*<\/li>\n?)+/g, '<ul>\n$&</ul>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
        .replace(/\n\n/g, '</p><p>');

    const panel = vscode.window.createWebviewPanel(
        `simple_model.explain.${component}`,
        `Explain: ${component}`,
        vscode.ViewColumn.One,
        { enableScripts: false }
    );
    panel.webview.html = `<!DOCTYPE html><html><head><style>
        body { font-family: -apple-system, sans-serif; padding: 24px; max-width: 800px; margin: auto; color: #e0e0e0; background: #001f5c; }
        h1 { border-bottom: 2px solid #5fd7ff; padding-bottom: 8px; }
        h2 { color: #5fd7ff; margin-top: 24px; }
        code { background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 3px; }
        a { color: #5fd7ff; }
    </style></head><body><p>${html}</p></body></html>`;
}