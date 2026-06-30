// src/views/webview/architecturePanel.ts
//
// Opens `generated/docs/architecture.html` in a VSCode WebView panel.
// - Auto-generates the file via `bootstrap.sh --target viz` if missing.
// - Rewrites local asset refs (script/link/img) to webview-safe URIs.
// - Sets a permissive-but-restrictive CSP that lets the Mermaid CDN load.
// - Handles two messages from the page:
//     { type: 'openStruct',     path: 'modules[N].components[M]' }
//        → reveal the key in struct.json (cursor lands on the line).
//     { type: 'openComponent',  component: 'DataLoader' }
//        → run simple_model.explainComponent.
//
// `architecture.html` is itself a single-file SPA: one external <script>
// (Mermaid CDN) and one inline <script type="application/json"> blob. The
// rewriter is a defensive measure so the same code handles future local
// CSS/JS/img references when the generator evolves.

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { CMD } from '../../cli/commandIds';
import type { Logger } from '../../util/logger';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import type { ResolvedPaths } from '../../cli/paths';

/** Panel type-key (used as `viewType` so panels of same type replace each other). */
const VIEW_TYPE = 'simple_model.architecture';

/** Track the currently-disposed panel to avoid stacking duplicates. */
let currentPanel: vscode.WebviewPanel | undefined;

/**
 * Public entry: open (or focus) the architecture panel.
 *
 * @param panelLogger vscode Logger (so we can record failures)
 * @param cli        BootstrapCli to re-run --target viz when file is missing
 * @param paths      ResolvedPaths so we can find struct.json + architecture.html
 */
export async function openArchitecturePanel(
    panelLogger: Logger,
    cli: BootstrapCli,
    paths: ResolvedPaths,
): Promise<void> {
    const docPath = path.join(paths.outputDir, 'docs', 'architecture.html');

    // 1. If user already has the panel open, just reveal it.
    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.One);
        return;
    }

    // 2. Ensure the HTML file exists; if not, generate it.
    if (!fs.existsSync(docPath)) {
        panelLogger.info('architecture.html missing — running --target viz');
        const exit = await cli.runStreaming({ args: ['--target', 'viz'] });
        if (exit !== 0 || !fs.existsSync(docPath)) {
            vscode.window.showErrorMessage(
                'simple_model: architecture.html not found and --target viz failed to produce it',
            );
            return;
        }
    }

    // 3. Build the panel.
    const panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'simple_model: architecture',
        vscode.ViewColumn.One,
        {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [vscode.Uri.file(paths.workspaceRoot)],
        },
    );

    // Cache so next call can reveal instead of recreate.
    currentPanel = panel;
    panel.onDidDispose(() => {
        if (currentPanel === panel) currentPanel = undefined;
    });

    // 4. Read the HTML, rewrite local asset refs, inject a CSP <meta>,
    //    then set as webview html.
    try {
        const raw = fs.readFileSync(docPath, 'utf8');
        const withAssets = rewriteLocalAssets(raw, docPath, panel.webview, paths.workspaceRoot);
        const rewritten = injectCsp(withAssets, panel.webview);
        panel.webview.html = rewritten;
    } catch (err) {
        const msg = (err as Error).message;
        panelLogger.error(`failed to load architecture.html: ${msg}`);
        vscode.window.showErrorMessage(`simple_model: failed to load architecture.html — ${msg}`);
        panel.dispose();
        return;
    }

    // 5. Wire message handler. The page may post:
    //    { type: 'openStruct',    path: 'modules[N].components[M]' }
    //    { type: 'openComponent', component: 'DataLoader' }
    panel.webview.onDidReceiveMessage(
        async (msg: unknown) => {
            if (!msg || typeof msg !== 'object') return;
            const m = msg as { type?: unknown; path?: unknown; component?: unknown };
            if (m.type === 'openStruct' && typeof m.path === 'string') {
                await revealStructPath(paths.structFile, m.path);
            } else if (m.type === 'openComponent' && typeof m.component === 'string') {
                await vscode.commands.executeCommand(CMD.explainComponent, undefined, m.component);
            }
        },
        undefined,
        // No explicit disposable: the panel itself is disposed when closed.
    );

    panelLogger.info(`architecture panel opened (${path.relative(paths.workspaceRoot, docPath)})`);
}

/**
 * Rewrite `<script src>`, `<link href>`, `<img src>` to use
 * `panel.webview.asWebviewUri(...)` so they survive the WebView sandbox.
 *
 * External (`http://`/`https://`) and inline (`data:`) URLs are left alone.
 */
export function rewriteLocalAssets(
    raw: string,
    docFilePath: string,
    webview: vscode.Webview,
    workspaceRoot: string,
): string {
    const docDir = path.dirname(docFilePath);

    // <script src="..."> / <script src='...'>
    // Capture attributes before src, then either a double-quoted or a
    // single-quoted URL. Bare URLs (no quotes) are also valid HTML5; we
    // handle them by using a non-anchored `[^>]*?` + allowing the URL
    // value itself to be quoted.
    const QUOTED = '(?:"([^"]*)"|\'([^\']*)\')';

    raw = raw.replace(
        new RegExp(`<script\\b([^>]*?)\\bsrc\\s*=\\s*${QUOTED}`, 'gi'),
        (_full, attrs: string, dq: string | undefined, sq: string | undefined) => {
            const quoted = dq !== undefined ? `"${dq}"` : `'${sq}'`;
            const url = dq !== undefined ? dq : (sq ?? '');
            const newUrl = rewriteUrl(url, docDir, webview, workspaceRoot);
            return `<script${attrs}src=${quoted[0]}${newUrl}${quoted[0]}`;
        },
    );

    // <link href="..."> — same shape as script src but `href`
    raw = raw.replace(
        new RegExp(`<link\\b([^>]*?)\\bhref\\s*=\\s*${QUOTED}`, 'gi'),
        (_full, attrs: string, dq: string | undefined, sq: string | undefined) => {
            const quoted = dq !== undefined ? `"${dq}"` : `'${sq}'`;
            const url = dq !== undefined ? dq : (sq ?? '');
            const newUrl = rewriteUrl(url, docDir, webview, workspaceRoot);
            return `<link${attrs}href=${quoted[0]}${newUrl}${quoted[0]}`;
        },
    );

    // <img src="...">
    raw = raw.replace(
        new RegExp(`<img\\b([^>]*?)\\bsrc\\s*=\\s*${QUOTED}`, 'gi'),
        (_full, attrs: string, dq: string | undefined, sq: string | undefined) => {
            const quoted = dq !== undefined ? `"${dq}"` : `'${sq}'`;
            const url = dq !== undefined ? dq : (sq ?? '');
            const newUrl = rewriteUrl(url, docDir, webview, workspaceRoot);
            return `<img${attrs}src=${quoted[0]}${newUrl}${quoted[0]}`;
        },
    );

    return raw;
}

/**
 * Strip surrounding matching quotes from an HTML attribute value
 * (e.g. `"https://x"` → `https://x`).
 */
function stripQuotes(quoted: string): string {
    if (quoted.length < 2) return quoted;
    const first = quoted[0];
    const last = quoted[quoted.length - 1];
    if ((first === '"' || first === "'") && first === last) {
        return quoted.slice(1, -1);
    }
    return quoted;
}

/**
 * Inject a restrictive Content-Security-Policy `<meta>` so the WebView
 * lets the Mermaid CDN load but refuses everything else. Inserted right
 * after `<head>` (or at the top of the document if no <head> is found).
 *
 * The exact policy mirrors the production requirement:
 *   default-src 'self' ${webview.cspSource};
 *   img-src    'self' data: ${webview.cspSource};
 *   style-src  'self' 'unsafe-inline';
 *   script-src 'self' 'unsafe-inline' ${webview.cspSource} https://cdn.jsdelivr.net;
 *
 * NOTE: VSCode already enforces a strict baseline CSP; this meta tag
 * further *relaxes* it just enough for Mermaid + inline JS to work.
 */
export function injectCsp(raw: string, webview: vscode.Webview): string {
    const policy = [
        `default-src 'self' ${webview.cspSource}`,
        `img-src 'self' data: ${webview.cspSource}`,
        `style-src 'self' 'unsafe-inline'`,
        `script-src 'self' 'unsafe-inline' ${webview.cspSource} https://cdn.jsdelivr.net`,
    ].join('; ');

    const meta = `<meta http-equiv="Content-Security-Policy" content="${policy.replace(/"/g, '&quot;')}">`;

    // Remove any pre-existing CSP meta so we don't end up with duplicates.
    const cleaned = raw.replace(
        /<meta\s+http-equiv\s*=\s*["']Content-Security-Policy["'][^>]*>\s*/gi,
        '',
    );

    // Insert right after `<head>` if present; otherwise prepend at <html>.
    if (/<head[^>]*>/i.test(cleaned)) {
        return cleaned.replace(/<head[^>]*>/i, (m) => `${m}\n${meta}`);
    }
    if (/<html[^>]*>/i.test(cleaned)) {
        return cleaned.replace(/<html[^>]*>/i, (m) => `${m}\n<head>${meta}</head>`);
    }
    return `${meta}\n${cleaned}`;
}

/**
 * Map one URL to a WebView-safe URI. Rules:
 * - Empty / already a data: URI              → unchanged
 * - http(s) URL (CDN, etc.)                  → unchanged
 * - Absolute filesystem path                 → asWebviewUri(Uri.file(...))
 * - Relative path                            → resolved against the doc dir first
 */
function rewriteUrl(
    url: string,
    docDir: string,
    webview: vscode.Webview,
    workspaceRoot: string,
): string {
    if (!url) return url;
    if (url.startsWith('data:') || url.startsWith('#')) return url;
    if (/^https?:\/\//i.test(url)) return url;

    let absPath: string;
    if (path.isAbsolute(url)) {
        absPath = url;
    } else {
        absPath = path.resolve(docDir, url);
    }

    // Refuse to serve anything outside the workspace.
    if (!absPath.startsWith(workspaceRoot + path.sep) && absPath !== workspaceRoot) {
        return url;
    }

    return webview.asWebviewUri(vscode.Uri.file(absPath)).toString();
}

/**
 * Reveal a dotted path like `modules[0].components[2]` in struct.json by
 * opening the file and moving the cursor to the matching JSON key/brace.
 */
async function revealStructPath(structFile: string, dottedPath: string): Promise<void> {
    if (!fs.existsSync(structFile)) {
        vscode.window.showWarningMessage('simple_model: struct.json not found');
        return;
    }
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(structFile));
    await vscode.window.showTextDocument(doc, { preview: false });

    const text = doc.getText();
    const offset = findJsonKeyOffset(text, dottedPath);
    if (offset < 0) {
        vscode.window.setStatusBarMessage(
            `simple_model: path "${dottedPath}" not found in struct.json`,
            3000,
        );
        return;
    }

    const pos = doc.positionAt(offset);
    const editor = vscode.window.activeTextEditor;
    if (editor) {
        editor.selection = new vscode.Selection(pos, pos);
        editor.revealRange(new vscode.Range(pos, pos));
    }
}

/**
 * Find the byte offset of the *value* for a JSON path like
 * `modules[0].components[2]`. Walks the path naively (assumes no escapes
 * inside string values — fine for our struct.json shape).
 */
function findJsonKeyOffset(text: string, dottedPath: string): number {
    let cursor = 0;
    const segments = dottedPath.split('.');

    for (const seg of segments) {
        const arrMatch = /^([A-Za-z_][\w-]*)\[(\d+)\]$/.exec(seg);
        if (arrMatch) {
            const key = arrMatch[1];
            const idx = parseInt(arrMatch[2], 10);

            // find "key"
            const keyRe = new RegExp(`"${key}"\\s*:`, 'g');
            keyRe.lastIndex = cursor;
            const km = keyRe.exec(text);
            if (!km) return -1;
            cursor = km.index + km[0].length;

            // find the n-th '[' after cursor (depth +1 at array open)
            let depth = 0;
            let arrIndex = -1;
            for (let i = cursor; i < text.length; i++) {
                const ch = text[i];
                if (ch === '[') {
                    if (depth === 0) {
                        depth = 1;
                        arrIndex = i;
                        cursor = i + 1;
                    } else {
                        depth++;
                    }
                } else if (ch === ']') {
                    depth--;
                    if (depth === 0) {
                        cursor = i + 1;
                        break;
                    }
                }
            }
            if (depth !== 0) return -1;

            // Now skip idx children inside the array. Children are objects
            // at top level separated by commas at depth 1.
            depth = 1;
            let childCount = 0;
            let childStart = cursor;
            for (let i = cursor; i < text.length; i++) {
                const ch = text[i];
                if (ch === '"' || ch === "'") {
                    // skip string literals
                    const quote = ch;
                    i++;
                    while (i < text.length && text[i] !== quote) {
                        if (text[i] === '\\') i++;
                        i++;
                    }
                    continue;
                }
                if (ch === '{' || ch === '[') depth++;
                else if (ch === '}' || ch === ']') {
                    depth--;
                    if (depth === 0) {
                        if (childCount === idx) {
                            return childStart;
                        }
                        cursor = i + 1;
                        break;
                    }
                } else if (ch === ',' && depth === 1) {
                    if (childCount === idx) return childStart;
                    childCount++;
                    // skip whitespace
                    let j = i + 1;
                    while (j < text.length && /\s/.test(text[j])) j++;
                    childStart = j;
                }
            }
            // If we wanted idx 0 and the array has at least one element,
            // childStart was set when we entered the loop.
            if (idx === 0 && childCount === 0) return childStart;
        } else {
            const keyRe = new RegExp(`"${seg}"\\s*:`, 'g');
            keyRe.lastIndex = cursor;
            const km = keyRe.exec(text);
            if (!km) return -1;
            cursor = km.index + km[0].length;
        }
    }
    return cursor;
}
