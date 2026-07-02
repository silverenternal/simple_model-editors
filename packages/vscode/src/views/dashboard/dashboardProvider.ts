// src/views/dashboard/dashboardProvider.ts
//
// Official VSCode WebviewViewProvider for the Dashboard.
// This file ONLY handles:
//   - State collection from struct.json / dev_queue.json
//   - Message passing (postMessage / onDidReceiveMessage)
//   - Serving the built React app from dist/webview/
//
// All UI rendering is done by React in the webview/ directory.

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import { readJsonSafe } from '../../util/json';
import type { DevQueue, Todo, Wave } from '../../types/lifecycle';

// ─── State types (mirrors webview/src/types.ts) ───────────────────────

interface DashboardState {
  overview: { currentWave: number; totalWaves: number; progressPercent: number; totalDone: number; totalPending: number; totalInProgress: number; health: 'healthy' | 'warning' | 'error' };
  waveTimeline: { waves: Array<{ index: number; status: string; progress: number; estimatedMinutes: number; todoCount: number; doneCount: number }> };
  taskBoard: { pending: TaskItem[]; running: TaskItem[]; completed: TaskItem[] };
  graph: { nodes: Array<{ id: string; label: string; group: string; status: string }>; edges: Array<{ from: string; to: string }> };
  ai: { nextTasks: Array<{ id: string; title: string; reason: string; priority: string }>; blockers: Array<{ id: string; title: string; blockedBy: string[] }>; recommendations: string[] };
}

interface TaskItem { id: string; title: string; priority: string; wave: number; module: string; component: string }
interface StructModule { name: string; language?: string; description?: string; components?: Array<{ name: string; imports?: string[]; description?: string; todos?: Array<{ id: string; task: string; status?: string; blocks?: string[] }> }> }
interface StructData { modules?: StructModule[] }

// ─── Provider ─────────────────────────────────────────────────────────

export class DashboardProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  public static readonly viewType = 'simple_model.dashboard';
  private view?: vscode.WebviewView;
  private disposables: vscode.Disposable[] = [];

  constructor(
    private readonly paths: ResolvedPaths,
    private readonly logger: Logger,
  ) {}

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.logger.info('resolveWebviewView called — Dashboard becoming visible');
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.getWebviewDistUri()],
    };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(
      async (msg: { type?: string; id?: string }) => {
        if (!msg?.type) return;
        const commands: Record<string, string> = {
          claimTodo: 'simple_model.claimTodo',
          completeTodo: 'simple_model.completeTodo',
          resetTodo: 'simple_model.resetTodo',
          explainComponent: 'simple_model.explainComponent',
          openCanvas: 'simple_model.openCanvas',
          openGraph3d: 'simple_model.openGraph3d',
        };
        if (msg.type === 'refresh') {
          this.pushState();
        } else if (commands[msg.type]) {
          await vscode.commands.executeCommand(commands[msg.type], msg.id);
        }
      },
      undefined,
      this.disposables,
    );

    this.pushState();
  }

  update(): void {
    this.pushState();
  }

  private pushState(): void {
    if (!this.view) return;
    this.view.webview.postMessage({ type: 'stateUpdate', state: this.buildState() });
  }

  private getWebviewDistUri(): vscode.Uri {
    const extDir = path.resolve(__dirname, '..', '..');
    return vscode.Uri.file(path.join(extDir, 'dist', 'webview'));
  }

  private getHtml(webview: vscode.Webview): string {
    const distUri = this.getWebviewDistUri();
    const indexPath = path.join(distUri.fsPath, 'index.html');

    if (!fs.existsSync(indexPath)) {
      this.logger.error(`Dashboard build not found at ${indexPath}. Run: cd webview && npm run build`);
      return `<!DOCTYPE html><html><body><p>Dashboard not built. Run: <code>cd webview && npm run build</code></p></body></html>`;
    }

    let html = fs.readFileSync(indexPath, 'utf-8');

    // Rewrite asset paths to webview URIs
    html = html.replace(/(src|href)="\/assets\//g, (_, attr) => {
      return `${attr}="${webview.asWebviewUri(vscode.Uri.file(path.join(distUri.fsPath, 'assets'))).toString()}/`;
    });

    // Inject CSP
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'unsafe-inline' ${webview.cspSource}; font-src ${webview.cspSource};">`;
    html = html.replace('<head>', `<head>${csp}`);

    return html;
  }

  // ─── State builders ─────────────────────────────────────────────────

  private buildState(): DashboardState {
    const queue = readJsonSafe<DevQueue>(this.paths.devQueueFile);
    const struct = readJsonSafe<StructData>(this.paths.structFile);
    return {
      overview: this.buildOverview(queue),
      waveTimeline: this.buildWaveTimeline(queue),
      taskBoard: this.buildTaskBoard(queue),
      graph: this.buildGraph(struct, queue),
      ai: this.buildAi(queue),
    };
  }

  private buildOverview(queue: DevQueue | null) {
    if (!queue) return { currentWave: 0, totalWaves: 0, progressPercent: 0, totalDone: 0, totalPending: 0, totalInProgress: 0, health: 'warning' as const };
    let done = 0, pending = 0, inProgress = 0, currentWave = 0;
    for (const wave of queue.waves) {
      let hasPending = false;
      for (const t of wave.todos) {
        if (t.status === 'done') done++;
        else if (t.status === 'in_progress') { inProgress++; hasPending = true; }
        else { pending++; hasPending = true; }
      }
      if (hasPending && !currentWave) currentWave = wave.wave;
    }
    if (!currentWave) currentWave = queue.waves.length;
    const total = done + pending + inProgress;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { currentWave, totalWaves: queue.waves.length, progressPercent: pct, totalDone: done, totalPending: pending, totalInProgress: inProgress, health: (pct >= 80 ? 'healthy' : pct >= 40 ? 'warning' : 'error') as 'healthy' | 'warning' | 'error' };
  }

  private buildWaveTimeline(queue: DevQueue | null) {
    if (!queue) return { waves: [] };
    return {
      waves: queue.waves.map((w) => {
        const done = w.todos.filter((t) => t.status === 'done').length;
        const total = w.todos.length;
        return { index: w.wave, status: done === total ? 'done' : 'active', progress: total > 0 ? done / total : 0, estimatedMinutes: this.estimateMinutes(w), todoCount: total, doneCount: done };
      }),
    };
  }

  private buildTaskBoard(queue: DevQueue | null) {
    if (!queue) return { pending: [], running: [], completed: [] };
    const pending: TaskItem[] = [], running: TaskItem[] = [], completed: TaskItem[] = [];
    for (const wave of queue.waves) {
      for (const t of wave.todos) {
        const item: TaskItem = { id: t.id, title: t.task, priority: t.priority ?? 'medium', wave: wave.wave, module: t.module ?? '', component: t.component ?? '' };
        if (t.status === 'done') completed.push(item);
        else if (t.status === 'in_progress') running.push(item);
        else pending.push(item);
      }
    }
    return { pending, running, completed };
  }

  private buildGraph(struct: StructData | null, queue: DevQueue | null) {
    if (!struct) return { nodes: [], edges: [] };
    const nodes: DashboardState['graph']['nodes'] = [];
    const edges: DashboardState['graph']['edges'] = [];
    const statusMap = new Map<string, string>();
    if (queue) for (const w of queue.waves) for (const t of w.todos) statusMap.set(t.id, t.status ?? 'pending');

    for (const mod of struct.modules ?? []) {
      nodes.push({ id: mod.name, label: mod.name, group: mod.name, status: 'module' });
      for (const comp of mod.components ?? []) {
        const id = `${mod.name}/${comp.name}`;
        let status = 'done';
        for (const t of comp.todos ?? []) {
          const s = statusMap.get(t.id) ?? t.status ?? 'pending';
          if (s === 'in_progress') status = 'in_progress';
          else if (s !== 'done' && status !== 'in_progress') status = 'pending';
        }
        nodes.push({ id, label: comp.name, group: mod.name, status });
        for (const imp of comp.imports ?? []) {
          const target = this.findNode(struct, imp);
          if (target) edges.push({ from: id, to: target });
        }
      }
    }
    return { nodes, edges };
  }

  private buildAi(queue: DevQueue | null) {
    if (!queue) return { nextTasks: [], blockers: [], recommendations: [] };
    const nextTasks: DashboardState['ai']['nextTasks'] = [];
    const blockers: DashboardState['ai']['blockers'] = [];
    const recommendations: string[] = [];

    for (const wave of queue.waves) {
      for (const t of wave.todos) {
        if (t.status === 'pending') {
          if (this.isBlocked(t, queue)) {
            blockers.push({ id: t.id, title: t.task, blockedBy: this.getBlockers(t, queue) });
          } else {
            nextTasks.push({ id: t.id, title: t.task, reason: `wave_${wave.wave}`, priority: t.priority ?? 'medium' });
          }
        }
      }
    }

    const prio: Record<string, number> = { high: 0, medium: 1, low: 2 };
    nextTasks.sort((a, b) => (prio[a.priority] ?? 1) - (prio[b.priority] ?? 1));

    if (blockers.length) recommendations.push(`${blockers.length} tasks blocked — resolve blockers first`);
    if (nextTasks.length > 5) recommendations.push(`${nextTasks.length} tasks ready — consider parallel execution`);

    return { nextTasks: nextTasks.slice(0, 10), blockers: blockers.slice(0, 10), recommendations };
  }

  private findNode(data: StructData, name: string): string | undefined {
    for (const m of data.modules ?? []) for (const c of m.components ?? []) if (c.name === name) return `${m.name}/${c.name}`;
    return undefined;
  }

  private isBlocked(todo: Todo, queue: DevQueue): boolean {
    for (const w of queue.waves) for (const t of w.todos) if (t.blocks?.includes(todo.id) && t.status !== 'done') return true;
    return false;
  }

  private getBlockers(todo: Todo, queue: DevQueue): string[] {
    const r: string[] = [];
    for (const w of queue.waves) for (const t of w.todos) if (t.blocks?.includes(todo.id) && t.status !== 'done') r.push(t.id);
    return r;
  }

  private estimateMinutes(wave: Wave): number {
    let m = 0;
    for (const t of wave.todos) {
      if (t.status === 'done') continue;
      m += t.status === 'in_progress' ? 2 : 5;
    }
    return m;
  }
}
