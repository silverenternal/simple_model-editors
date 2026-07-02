// src/views/treeView/simpleModelTreeProvider.ts
//
// TreeDataProvider for the "simple_model" activity-bar view.
// Tree structure aligns with TodoBoard.groups (by wave).
// Each todo node carries structured metadata (blocks, progress).
//
// Branches:
//   - Status (drift + pre-flight summary)
//   - Waves (read from .ai/dev_queue.json; each wave -> status groups)
//   - Modules (read from struct.json; each module -> components)
//
// Click handlers:
//   todo-pending    -> claim (or explain, per settings.tree.todoClickAction)
//   todo-in_progress -> complete
//   todo-done       -> reset
//   component       -> explain
//   drift           -> run pre-flight

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as crypto from 'crypto';
import type { Logger } from '../../util/logger';
import type { SimpleModelSettings } from '../../util/settings';
import type { ResolvedPaths } from '../../cli/paths';
import { CMD } from '../../cli/commandIds';
import { readJsonSafe } from '../../util/json';
import type { DevQueue } from '../../types/devQueue';
import type { State } from '../../types/state';
import type { Todo } from '../../types/lifecycle';

type NodeKind =
    | 'root' | 'status' | 'drift'
    | 'waves-root' | 'wave' | 'group-pending' | 'group-in_progress' | 'group-done'
    | 'todo-pending' | 'todo-in-progress' | 'todo-done'
    | 'modules-root' | 'module' | 'component';

interface BaseNode {
    kind: NodeKind;
    label: string;
    description?: string;
    tooltip?: string;
    /** internal fields */
    id?: string;
    component?: string;
    wave?: number;
}

interface ComponentNode extends BaseNode {
    kind: 'component';
    component: string;
}

interface TodoNode extends BaseNode {
    kind: 'todo-pending' | 'todo-in-progress' | 'todo-done';
    id: string;
    component?: string;
}

interface WaveNode extends BaseNode {
    kind: 'wave';
    wave: number;
}

export class SimpleModelTreeProvider implements vscode.TreeDataProvider<BaseNode> {
    private readonly _onDidChange = new vscode.EventEmitter<BaseNode | void>();
    readonly onDidChangeTreeData = this._onDidChange.event;
    private paths?: ResolvedPaths;

    constructor(
        paths: ResolvedPaths,
        private readonly settings: SimpleModelSettings,
        private readonly logger: Logger,
    ) {
        this.paths = paths;
    }

    setPaths(paths: ResolvedPaths): void {
        this.paths = paths;
    }

    refresh(): void {
        this._onDidChange.fire();
    }

    getTreeItem(node: BaseNode): vscode.TreeItem {
        const item = new vscode.TreeItem(node.label, this.collapsibleState(node));
        item.description = node.description;
        item.tooltip = node.tooltip;
        item.contextValue = node.kind;
        item.iconPath = this.iconFor(node);
        item.command = this.commandFor(node);
        return item;
    }

    getChildren(node?: BaseNode): BaseNode[] {
        if (!this.paths) return [];

        // Root
        if (!node) {
            return this.rootChildren();
        }

        switch (node.kind) {
            case 'waves-root':   return this.waveChildren();
            case 'wave':         return this.waveGroups(node);
            case 'modules-root': return this.moduleChildren();
            case 'module':       return this.componentChildren(node);
            default:             return [];
        }
    }

    // --- root ---

    private rootChildren(): BaseNode[] {
        const out: BaseNode[] = [];
        out.push({ kind: 'status', label: 'Status', description: 'click to view report' });
        if (this.checkDrift()) {
            out.push({ kind: 'drift', label: 'Drift detected', description: 'click to run pre-flight' });
        }
        const queue = readJsonSafe<DevQueue>(this.paths!.devQueueFile);
        if (this.settings.tree.showWaves && queue?.waves?.length) {
            out.push({ kind: 'waves-root', label: `Waves (${queue.waves.length})` });
        }
        if (this.settings.tree.showModules) {
            const data = readJsonSafe<{ modules?: unknown[] }>(this.paths!.structFile);
            const n = (data?.modules ?? []).length;
            if (n > 0) out.push({ kind: 'modules-root', label: `Modules (${n})` });
        }
        return out;
    }

    // --- waves ---

    private waveChildren(): BaseNode[] {
        const queue = readJsonSafe<DevQueue>(this.paths!.devQueueFile);
        if (!queue) return [];
        return queue.waves.map<WaveNode>(w => ({
            kind: 'wave',
            wave: w.wave,
            label: `Wave ${w.wave}`,
            description: `${w.todos.filter(t => t.status === 'done').length}/${w.todos.length} done`,
            tooltip: `${w.todos.length} todos in wave ${w.wave}`,
        }));
    }

    private waveGroups(node: BaseNode): BaseNode[] {
        if (node.kind !== 'wave') return [];
        const waveNum = node.wave ?? -1;
        const queue = readJsonSafe<DevQueue>(this.paths!.devQueueFile);
        const w = queue?.waves.find(x => x.wave === waveNum);
        if (!w) return [];
        const out: BaseNode[] = [];
        const pending = w.todos.filter(t => !t.status || t.status === 'pending');
        const inProg  = w.todos.filter(t => t.status === 'in_progress');
        const done    = w.todos.filter(t => t.status === 'done');
        if (pending.length) {
            out.push({ kind: 'group-pending', label: `Pending (${pending.length})` });
            for (const t of pending) out.push(this.todoNode(t, 'todo-pending'));
        }
        if (inProg.length) {
            out.push({ kind: 'group-in_progress', label: `In progress (${inProg.length})` });
            for (const t of inProg) out.push(this.todoNode(t, 'todo-in-progress'));
        }
        if (done.length) {
            out.push({ kind: 'group-done', label: `Done (${done.length})` });
            for (const t of done) out.push(this.todoNode(t, 'todo-done'));
        }
        return out;
    }

    private todoNode(t: Todo, kind: 'todo-pending' | 'todo-in-progress' | 'todo-done'): TodoNode {
        const tooltip = [
            t.task,
            t.priority ? `priority: ${t.priority}` : null,
            t.module && t.component ? `${t.module}/${t.component}` : null,
            t.blocks?.length ? `blocks: ${t.blocks.join(', ')}` : null,
        ].filter(Boolean).join('\n');
        return {
            kind,
            id: t.id,
            component: t.component,
            label: t.id,
            description: t.task,
            tooltip,
        };
    }

    // --- modules ---

    private moduleChildren(): BaseNode[] {
        const data = readJsonSafe<{ modules?: Array<{ name: string; components?: Array<{ name: string; description?: string }> }> }>(this.paths!.structFile);
        return (data?.modules ?? []).map(m => ({
            kind: 'module' as const,
            label: m.name,
            description: `${(m.components ?? []).length} components`,
        }));
    }

    private componentChildren(node: BaseNode): ComponentNode[] {
        const data = readJsonSafe<{ modules?: Array<{ name: string; components?: Array<{ name: string; description?: string }> }> }>(this.paths!.structFile);
        const mod = (data?.modules ?? []).find(m => m.name === node.label);
        if (!mod) return [];
        return (mod.components ?? []).map<ComponentNode>(c => ({
            kind: 'component',
            component: c.name,
            label: c.name,
            description: c.description?.slice(0, 60),
            tooltip: c.description,
        }));
    }

    // --- helpers ---

    private iconFor(node: BaseNode): vscode.ThemeIcon {
        switch (node.kind) {
            case 'status':                 return new vscode.ThemeIcon('dashboard');
            case 'drift':                  return new vscode.ThemeIcon('warning');
            case 'waves-root':             return new vscode.ThemeIcon('list-tree');
            case 'wave':                   return new vscode.ThemeIcon('chevron-right');
            case 'group-pending':          return new vscode.ThemeIcon('circle-outline');
            case 'group-in_progress':      return new vscode.ThemeIcon('sync');
            case 'group-done':             return new vscode.ThemeIcon('check');
            case 'todo-pending':           return new vscode.ThemeIcon('circle-outline');
            case 'todo-in-progress':       return new vscode.ThemeIcon('sync');
            case 'todo-done':              return new vscode.ThemeIcon('pass');
            case 'modules-root':            return new vscode.ThemeIcon('package');
            case 'module':                 return new vscode.ThemeIcon('symbol-package');
            case 'component':              return new vscode.ThemeIcon('symbol-class');
            default:                       return new vscode.ThemeIcon('circle');
        }
    }

    private commandFor(node: BaseNode): vscode.Command | undefined {
        switch (node.kind) {
            case 'status':                 return { command: CMD.statusReport, title: 'Show status report' };
            case 'drift':                  return { command: CMD.runPreFlight, title: 'Run pre-flight' };
            case 'todo-pending': {
                const t = node as TodoNode;
                return this.settings.tree.todoClickAction === 'claim'
                    ? { command: CMD.claimTodo,    title: 'Claim',   arguments: [undefined, t.id] }
                    : { command: CMD.explainComponent, title: 'Explain', arguments: [undefined, t.component] };
            }
            case 'todo-in-progress': {
                const t = node as TodoNode;
                return { command: CMD.completeTodo, title: 'Complete', arguments: [undefined, t.id] };
            }
            case 'todo-done': {
                const t = node as TodoNode;
                return { command: CMD.resetTodo, title: 'Reset', arguments: [undefined, t.id] };
            }
            case 'component': {
                const c = node as ComponentNode;
                return { command: CMD.explainComponent, title: 'Explain', arguments: [undefined, c.component] };
            }
            default: return undefined;
        }
    }

    private collapsibleState(node: BaseNode): vscode.TreeItemCollapsibleState {
        switch (node.kind) {
            case 'waves-root':
            case 'wave':
            case 'modules-root':
            case 'module':
            case 'group-pending':
            case 'group-in_progress':
            case 'group-done':
                return vscode.TreeItemCollapsibleState.Collapsed;
            default:
                return vscode.TreeItemCollapsibleState.None;
        }
    }

    private checkDrift(): boolean {
        if (!this.paths?.structFile || !fs.existsSync(this.paths.structFile)) return false;
        const state = readJsonSafe<State>(this.paths.stateFile);
        if (!state?.struct_hash) return true;
        try {
            const cur = crypto.createHash('sha256').update(fs.readFileSync(this.paths.structFile)).digest('hex');
            return cur !== state.struct_hash;
        } catch {
            return false;
        }
    }
}