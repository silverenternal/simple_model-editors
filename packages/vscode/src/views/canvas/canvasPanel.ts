// src/views/canvas/canvasPanel.ts
//
// WebView host for the Live Architecture Canvas.
// - Receives struct.json data via postMessage
// - Renders d3-force graph in WebView
// - Handles node click → navigate to struct.json
// - Persists layout via CanvasLayoutStore
// - Uses structured ComponentsGraph interface

import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import type { BootstrapCli } from '../../cli/bootstrapCli';
import { readJsonSafe } from '../../util/json';
import type { DevQueue } from '../../types/lifecycle';
import type { ComponentsGraph, GraphNode, GraphEdge, ComponentStatus, EdgeRelation } from '../../types/uiContract';
import { CanvasLayoutStore } from './canvasLayoutStore';

const VIEW_TYPE = 'simple_model.canvas';

let currentPanel: vscode.WebviewPanel | undefined;

interface StructData {
    project?: { name?: string };
    modules?: Array<{
        name: string;
        language?: string;
        description?: string;
        components?: Array<{
            name: string;
            language?: string;
            description?: string;
            exports?: string[];
            imports?: string[];
            todos?: Array<{
                id: string;
                task?: string;
                status?: string;
                blocks?: string[];
            }>;
        }>;
    }>;
}

// Extended node for canvas rendering
interface CanvasNode {
    id: string;
    label: string;
    group: string;
    language: string;
    type: 'module' | 'component';
    description?: string;
    status: ComponentStatus;
    has_error: boolean;
}

interface CanvasEdge {
    from: string;
    to: string;
    relation: EdgeRelation;
    highlight: boolean;
}

interface CanvasData {
    nodes: CanvasNode[];
    edges: CanvasEdge[];
    layout: Record<string, { x: number; y: number }>;
}

export async function openCanvasPanel(
    panelLogger: Logger,
    cli: BootstrapCli,
    paths: ResolvedPaths,
): Promise<void> {
    // Reveal existing panel
    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.One);
        return;
    }

    // Load struct data
    const structData = readJsonSafe<StructData>(paths.structFile);
    if (!structData) {
        vscode.window.showErrorMessage('simple_model: struct.json not found or invalid');
        return;
    }

    // Load dev_queue for status data
    const queue = readJsonSafe<DevQueue>(paths.devQueueFile);

    // Load persisted layout
    const layoutStore = new CanvasLayoutStore(paths);
    const layout = layoutStore.load();

    // Create panel
    const panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'simple_model: Architecture Canvas',
        vscode.ViewColumn.One,
        {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [vscode.Uri.file(paths.workspaceRoot)],
        },
    );

    currentPanel = panel;
    panel.onDidDispose(() => {
        if (currentPanel === panel) currentPanel = undefined;
    });

    // Build structured graph data
    const canvasData = buildCanvasData(structData, queue, layout);

    // Set HTML content
    panel.webview.html = getCanvasHtml(panel.webview, canvasData);

    // Handle messages from WebView
    panel.webview.onDidReceiveMessage(
        async (msg: unknown) => {
            if (!msg || typeof msg !== 'object') return;
            const m = msg as { type?: string; positions?: Record<string, { x: number; y: number }>; node?: string };

            switch (m.type) {
                case 'layoutChanged':
                    if (m.positions) {
                        layoutStore.save(m.positions);
                    }
                    break;
                case 'nodeClicked':
                    if (m.node) {
                        await navigateToComponent(paths.structFile, m.node, panelLogger);
                    }
                    break;
            }
        },
        undefined,
    );

    // Watch struct.json and dev_queue.json for changes and push updates
    const updateGraph = () => {
        const updatedStruct = readJsonSafe<StructData>(paths.structFile);
        const updatedQueue = readJsonSafe<DevQueue>(paths.devQueueFile);
        if (updatedStruct) {
            const updatedData = buildCanvasData(updatedStruct, updatedQueue, layoutStore.load());
            panel.webview.postMessage({ type: 'updateData', data: updatedData });
        }
    };
    const structWatcher = fs.watch(paths.structFile, updateGraph);
    const queueWatcher = paths.devQueueFile ? fs.watch(paths.devQueueFile, updateGraph) : undefined;
    panel.onDidDispose(() => {
        structWatcher.close();
        queueWatcher?.close();
    });

    panelLogger.info('canvas panel opened');
}

async function navigateToComponent(structFile: string, componentName: string, logger: Logger): Promise<void> {
    try {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(structFile));
        await vscode.window.showTextDocument(doc, { preview: false });

        const text = doc.getText();
        const lines = text.split('\n');

        // Find the component name line
        for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes(`"name": "${componentName}"`)) {
                const pos = new vscode.Position(i, 0);
                const editor = vscode.window.activeTextEditor;
                if (editor) {
                    editor.selection = new vscode.Selection(pos, pos);
                    editor.revealRange(new vscode.Range(pos, pos));
                }
                return;
            }
        }
    } catch (err) {
        logger.error(`failed to navigate to component ${componentName}: ${(err as Error).message}`);
    }
}

function buildCanvasData(
    structData: StructData,
    queue: DevQueue | null,
    layout: Record<string, { x: number; y: number }>,
): CanvasData {
    const nodes: CanvasNode[] = [];
    const edges: CanvasEdge[] = [];
    const todoStatusMap = new Map<string, string>();

    // Build todo status map from dev_queue
    if (queue) {
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                todoStatusMap.set(todo.id, todo.status ?? 'pending');
            }
        }
    }

    // Build nodes and edges from struct data
    for (const mod of structData.modules ?? []) {
        // Infer module status from its components' todos
        let moduleStatus: ComponentStatus = 'done';
        let moduleHasError = false;

        for (const comp of mod.components ?? []) {
            for (const todo of comp.todos ?? []) {
                const status = todoStatusMap.get(todo.id) ?? todo.status ?? 'pending';
                if (status === 'in_progress') moduleStatus = 'in_progress';
                else if (status !== 'done' && moduleStatus !== 'in_progress') moduleStatus = 'pending';
            }
        }

        nodes.push({
            id: mod.name,
            label: mod.name,
            group: mod.name,
            language: mod.language ?? 'typescript',
            type: 'module',
            description: mod.description,
            status: moduleStatus,
            has_error: moduleHasError,
        });

        for (const comp of mod.components ?? []) {
            const compId = `${mod.name}/${comp.name}`;

            // Infer component status from its todos
            let compStatus: ComponentStatus = 'done';
            let compHasError = false;
            for (const todo of comp.todos ?? []) {
                const status = todoStatusMap.get(todo.id) ?? todo.status ?? 'pending';
                if (status === 'in_progress') compStatus = 'in_progress';
                else if (status !== 'done' && compStatus !== 'in_progress') compStatus = 'pending';
            }

            nodes.push({
                id: compId,
                label: comp.name,
                group: mod.name,
                language: comp.language ?? mod.language ?? 'typescript',
                type: 'component',
                description: comp.description,
                status: compStatus,
                has_error: compHasError,
            });

            // Add import edges with relation type
            for (const imp of comp.imports ?? []) {
                const targetComp = findComponentNode(structData, imp);
                if (targetComp) {
                    edges.push({
                        from: compId,
                        to: targetComp,
                        relation: 'import',
                        highlight: false,
                    });
                }
            }
        }
    }

    // Add blocker edges from todos
    if (queue) {
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                if (todo.blocks?.length) {
                    const fromNode = findTodoNode(structData, todo.id);
                    if (fromNode) {
                        for (const blockedId of todo.blocks) {
                            const toNode = findTodoNode(structData, blockedId);
                            if (toNode) {
                                edges.push({
                                    from: fromNode,
                                    to: toNode,
                                    relation: 'blocks',
                                    highlight: todo.status !== 'done',
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    return { nodes, edges, layout };
}

function findComponentNode(data: StructData, name: string): string | undefined {
    for (const mod of data.modules ?? []) {
        for (const comp of mod.components ?? []) {
            if (comp.name === name) {
                return `${mod.name}/${comp.name}`;
            }
        }
    }
    return undefined;
}

function findTodoNode(data: StructData, todoId: string): string | undefined {
    for (const mod of data.modules ?? []) {
        for (const comp of mod.components ?? []) {
            for (const todo of comp.todos ?? []) {
                if (todo.id === todoId) {
                    return `${mod.name}/${comp.name}`;
                }
            }
        }
    }
    return undefined;
}

function getCanvasHtml(
    webview: vscode.Webview,
    canvasData: CanvasData,
): string {
    const dataJson = JSON.stringify(canvasData);
    const cspSource = webview.cspSource;

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' ${cspSource} https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net;">
    <title>Architecture Canvas</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: #1e1e1e;
            color: #d4d4d4;
            overflow: hidden;
        }
        #toolbar {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            height: 40px;
            background: #252526;
            border-bottom: 1px solid #3c3c3c;
            display: flex;
            align-items: center;
            padding: 0 12px;
            z-index: 100;
            gap: 8px;
        }
        #search {
            background: #3c3c3c;
            border: 1px solid #555;
            color: #d4d4d4;
            padding: 4px 8px;
            border-radius: 4px;
            font-size: 12px;
            width: 200px;
        }
        #search:focus { outline: 1px solid #007acc; }
        .filter-btn {
            background: #3c3c3c;
            border: 1px solid #555;
            color: #d4d4d4;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 11px;
            cursor: pointer;
        }
        .filter-btn.active { background: #007acc; border-color: #007acc; }
        .filter-btn:hover { background: #4a4a4a; }
        #canvas {
            position: fixed;
            top: 40px;
            left: 0;
            right: 0;
            bottom: 0;
        }
        .node {
            cursor: pointer;
            transition: opacity 0.2s;
        }
        .node rect {
            rx: 6;
            ry: 6;
            stroke-width: 2;
        }
        .node text {
            font-size: 12px;
            fill: #d4d4d4;
            text-anchor: middle;
            dominant-baseline: central;
            pointer-events: none;
        }
        .node.component rect { stroke-width: 1; stroke-dasharray: 4; }
        .node.module rect { stroke-width: 2; }
        .edge {
            stroke: #555;
            stroke-width: 1.5;
            fill: none;
            marker-end: url(#arrowhead);
        }
        .edge.blocks { stroke: #f44747; stroke-width: 2; }
        .edge.highlight { stroke: #d7ba7d; stroke-width: 2.5; }
        .edge.import { stroke: #555; }
        .edge.depends { stroke: #555; stroke-dasharray: 4; }
        .pulse {
            animation: pulse-ring 1.5s ease-out infinite;
        }
        @keyframes pulse-ring {
            0% { r: 20; opacity: 0.8; }
            100% { r: 35; opacity: 0; }
        }
        .hidden { opacity: 0.1; }
        .highlight rect { stroke: #007acc !important; stroke-width: 3 !important; }
    </style>
</head>
<body>
    <div id="toolbar">
        <input type="text" id="search" placeholder="Search components...">
        <div id="module-filters"></div>
    </div>
    <svg id="canvas">
        <defs>
            <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill="#555"/>
            </marker>
        </defs>
    </svg>
    <script src="https://cdn.jsdelivr.net/npm/d3@7/dist/d3.min.js"></script>
    <script>
    (function() {
        const vscode = acquireVsCodeApi();
        const data = ${dataJson};
        const svg = d3.select('#canvas');
        const width = window.innerWidth;
        const height = window.innerHeight - 40;

        // Language colors
        const langColors = {
            python: '#3572A5',
            rust: '#dea584',
            go: '#00ADD8',
            typescript: '#3178c6'
        };

        // Module filter state
        const activeModules = new Set(data.nodes.filter(n => n.type === 'module').map(n => n.group));

        // Build nodes with layout persistence
        const nodes = data.nodes.map(n => ({
            ...n,
            x: data.layout[n.id]?.x ?? (width / 2 + (Math.random() - 0.5) * 300),
            y: data.layout[n.id]?.y ?? (height / 2 + (Math.random() - 0.5) * 300),
        }));

        const edges = data.edges;

        // Create module filter buttons
        const filterDiv = document.getElementById('module-filters');
        const modules = [...new Set(nodes.map(n => n.group))];
        modules.forEach(mod => {
            const btn = document.createElement('button');
            btn.className = 'filter-btn active';
            btn.textContent = mod;
            btn.onclick = () => {
                if (activeModules.has(mod)) {
                    activeModules.delete(mod);
                    btn.classList.remove('active');
                } else {
                    activeModules.add(mod);
                    btn.classList.add('active');
                }
                updateVisibility();
            };
            filterDiv.appendChild(btn);
        });

        // Force simulation
        const simulation = d3.forceSimulation(nodes)
            .force('link', d3.forceLink(edges).id(d => d.id).distance(150))
            .force('charge', d3.forceManyBody().strength(-300))
            .force('center', d3.forceCenter(width / 2, height / 2))
            .force('collision', d3.forceCollide().radius(40));

        // Edge elements
        const edgeElems = svg.append('g')
            .selectAll('line')
            .data(edges)
            .join('line')
            .attr('class', d => 'edge ' + (d.relation || 'import') + (d.highlight ? ' highlight' : ''));

        // Node groups
        const nodeElems = svg.append('g')
            .selectAll('g')
            .data(nodes)
            .join('g')
            .attr('class', d => 'node ' + d.type)
            .call(d3.drag()
                .on('start', dragStarted)
                .on('drag', dragged)
                .on('end', dragEnded))
            .on('click', (event, d) => {
                vscode.postMessage({ type: 'nodeClicked', node: d.label });
            });

        // Node rectangles
        nodeElems.append('rect')
            .attr('width', d => d.type === 'module' ? 120 : 100)
            .attr('height', 30)
            .attr('x', d => d.type === 'module' ? -60 : -50)
            .attr('y', -15)
            .attr('fill', d => {
                const color = langColors[d.language] || '#666';
                return d.type === 'module' ? color : color + '40';
            })
            .attr('stroke', d => {
                // Status-based stroke color
                if (d.status === 'done') return '#4ec9b0';
                if (d.status === 'in_progress') return '#d7ba7d';
                if (d.has_error) return '#f44747';
                return langColors[d.language] || '#666';
            })
            .attr('stroke-width', d => {
                if (d.status === 'in_progress') return 3;
                if (d.has_error) return 3;
                return undefined; // use CSS default
            });

        // Node labels
        nodeElems.append('text')
            .text(d => d.label)
            .attr('dy', 0);

        // Pending todo pulse rings
        nodeElems.filter(d => d.status === 'pending')
            .append('circle')
            .attr('r', 20)
            .attr('fill', 'none')
            .attr('stroke', '#f44747')
            .attr('stroke-width', 2)
            .attr('class', 'pulse');

        // Done indicator
        nodeElems.filter(d => d.status === 'done')
            .append('text')
            .text('✓')
            .attr('x', 40)
            .attr('y', -10)
            .attr('fill', '#4ec9b0')
            .attr('font-size', '14px');

        // Tick function
        simulation.on('tick', () => {
            edgeElems
                .attr('x1', d => d.source.x)
                .attr('y1', d => d.source.y)
                .attr('x2', d => d.target.x)
                .attr('y2', d => d.target.y);

            nodeElems.attr('transform', d => 'translate(' + d.x + ',' + d.y + ')');
        });

        // Drag functions
        function dragStarted(event, d) {
            if (!event.active) simulation.alphaTarget(0.3).restart();
            d.fx = d.x;
            d.fy = d.y;
        }

        function dragged(event, d) {
            d.fx = event.x;
            d.fy = event.y;
        }

        function dragEnded(event, d) {
            if (!event.active) simulation.alphaTarget(0);
            // Keep position fixed after drag
            // d.fx and d.fy remain set

            // Save layout
            const positions = {};
            nodes.forEach(n => {
                positions[n.id] = { x: n.x, y: n.y };
            });
            vscode.postMessage({ type: 'layoutChanged', positions });
        }

        // Search
        const searchInput = document.getElementById('search');
        searchInput.addEventListener('input', () => {
            const query = searchInput.value.toLowerCase();
            nodeElems.classed('highlight', d => {
                return query && d.label.toLowerCase().includes(query);
            });
            nodeElems.classed('hidden', d => {
                return query && !d.label.toLowerCase().includes(query);
            });
            edgeElems.classed('hidden', d => {
                return query && !d.source.label.toLowerCase().includes(query) && !d.target.label.toLowerCase().includes(query);
            });
        });

        // Module filter
        function updateVisibility() {
            nodeElems.classed('hidden', d => !activeModules.has(d.group));
            edgeElems.classed('hidden', d => !activeModules.has(d.source.group) || !activeModules.has(d.target.group));
        }

        // Handle data updates from extension
        window.addEventListener('message', event => {
            if (event.data.type === 'updateData') {
                // Reload page with new data
                location.reload();
            }
        });

        // Save initial layout after simulation stabilizes
        simulation.on('end', () => {
            const positions = {};
            nodes.forEach(n => {
                positions[n.id] = { x: n.x, y: n.y };
            });
            vscode.postMessage({ type: 'layoutChanged', positions });
        });
    })();
    </script>
</body>
</html>`;
}
