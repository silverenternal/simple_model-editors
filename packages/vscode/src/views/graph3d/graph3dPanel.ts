// src/views/graph3d/graph3dPanel.ts
//
// 3D Dependency Graph: Three.js force-directed graph with interactive exploration.
// - Sphere nodes colored by module
// - Curve edges for imports (solid), depends (dashed), blocks (red)
// - Pending todos shake + red glow
// - Done nodes show ✓ texture
// - In-progress nodes show yellow ring
// - Hover shows component summary
// - Click navigates to struct.json
// - Uses structured ComponentsGraph interface

import * as vscode from 'vscode';
import * as fs from 'fs';
import type { Logger } from '../../util/logger';
import type { ResolvedPaths } from '../../cli/paths';
import { readJsonSafe } from '../../util/json';
import type { DevQueue } from '../../types/lifecycle';
import type { ComponentStatus, EdgeRelation } from '../../types/uiContract';

const VIEW_TYPE = 'simple_model.graph3d';

let currentPanel: vscode.WebviewPanel | undefined;

interface StructData {
    modules?: Array<{
        name: string;
        language?: string;
        description?: string;
        components?: Array<{
            name: string;
            language?: string;
            description?: string;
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

// Structured graph node
interface Graph3dNode {
    id: string;
    label: string;
    group: string;
    language: string;
    type: 'module' | 'component';
    description?: string;
    status: ComponentStatus;
    has_error: boolean;
}

interface Graph3dEdge {
    from: string;
    to: string;
    relation: EdgeRelation;
    highlight: boolean;
}

interface Graph3dData {
    nodes: Graph3dNode[];
    edges: Graph3dEdge[];
}

export async function openGraph3dPanel(
    panelLogger: Logger,
    paths: ResolvedPaths,
): Promise<void> {
    if (currentPanel) {
        currentPanel.reveal(vscode.ViewColumn.One);
        return;
    }

    const structData = readJsonSafe<StructData>(paths.structFile);
    if (!structData) {
        vscode.window.showErrorMessage('simple_model: struct.json not found');
        return;
    }

    // Load dev_queue for status data
    const queue = readJsonSafe<DevQueue>(paths.devQueueFile);

    const panel = vscode.window.createWebviewPanel(
        VIEW_TYPE,
        'simple_model: 3D Dependency Graph',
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
    const graphData = buildGraph3dData(structData, queue);

    panel.webview.html = getGraph3dHtml(panel.webview, graphData);

    // Handle messages
    panel.webview.onDidReceiveMessage(
        async (msg: unknown) => {
            if (!msg || typeof msg !== 'object') return;
            const m = msg as { type?: string; node?: string };

            if (m.type === 'nodeClicked' && m.node) {
                await navigateToComponent(paths.structFile, m.node, panelLogger);
            }
        },
        undefined,
    );

    // Watch struct.json and dev_queue.json for changes
    const updateGraph = () => {
        const updatedStruct = readJsonSafe<StructData>(paths.structFile);
        const updatedQueue = readJsonSafe<DevQueue>(paths.devQueueFile);
        if (updatedStruct) {
            const newData = buildGraph3dData(updatedStruct, updatedQueue);
            panel.webview.postMessage({ type: 'updateData', data: newData });
        }
    };
    const structWatcher = fs.watch(paths.structFile, updateGraph);
    const queueWatcher = paths.devQueueFile ? fs.watch(paths.devQueueFile, updateGraph) : undefined;
    panel.onDidDispose(() => {
        structWatcher.close();
        queueWatcher?.close();
    });

    panelLogger.info('3D graph panel opened');
}

function buildGraph3dData(structData: StructData, queue: DevQueue | null): Graph3dData {
    const nodes: Graph3dNode[] = [];
    const edges: Graph3dEdge[] = [];
    const todoStatusMap = new Map<string, string>();

    // Build todo status map from dev_queue
    if (queue) {
        for (const wave of queue.waves) {
            for (const todo of wave.todos) {
                todoStatusMap.set(todo.id, todo.status ?? 'pending');
            }
        }
    }

    for (const mod of structData.modules ?? []) {
        // Infer module status
        let moduleStatus: ComponentStatus = 'done';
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
            has_error: false,
        });

        for (const comp of mod.components ?? []) {
            const compId = `${mod.name}/${comp.name}`;

            // Infer component status
            let compStatus: ComponentStatus = 'done';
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
                has_error: false,
            });

            // Import edges
            for (const imp of comp.imports ?? []) {
                const target = findNode(nodes, imp);
                if (target) {
                    edges.push({
                        from: compId,
                        to: target,
                        relation: 'import',
                        highlight: false,
                    });
                }
            }
        }
    }

    // Blocker edges from todos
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

    return { nodes, edges };
}

function findNode(nodes: Graph3dNode[], name: string): string | undefined {
    const exact = nodes.find(n => n.id === name || n.label === name);
    if (exact) return exact.id;
    const partial = nodes.find(n => n.id.endsWith(`/${name}`) || n.label === name);
    return partial?.id;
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

async function navigateToComponent(structFile: string, componentName: string, logger: Logger): Promise<void> {
    try {
        const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(structFile));
        await vscode.window.showTextDocument(doc, { preview: false });
        const text = doc.getText();
        const lines = text.split('\n');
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

function getGraph3dHtml(webview: vscode.Webview, graphData: Graph3dData): string {
    const cspSource = webview.cspSource;
    const dataJson = JSON.stringify(graphData);

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self' ${cspSource} https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net;">
    <title>3D Dependency Graph</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { overflow: hidden; background: #1e1e1e; }
        #info {
            position: fixed;
            top: 10px;
            left: 10px;
            background: rgba(37, 37, 38, 0.9);
            padding: 8px 12px;
            border-radius: 6px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 12px;
            color: #d4d4d4;
            z-index: 100;
            pointer-events: none;
        }
        #tooltip {
            position: fixed;
            background: rgba(37, 37, 38, 0.95);
            padding: 8px 12px;
            border-radius: 6px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 12px;
            color: #d4d4d4;
            z-index: 100;
            pointer-events: none;
            display: none;
            max-width: 300px;
        }
        #legend {
            position: fixed;
            bottom: 10px;
            right: 10px;
            background: rgba(37, 37, 38, 0.9);
            padding: 8px 12px;
            border-radius: 6px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
            font-size: 11px;
            color: #d4d4d4;
            z-index: 100;
        }
        .legend-item { display: flex; align-items: center; gap: 6px; margin: 2px 0; }
        .legend-color { width: 12px; height: 12px; border-radius: 50%; }
    </style>
</head>
<body>
    <div id="info">Drag to rotate • Scroll to zoom • Click node to navigate</div>
    <div id="tooltip"></div>
    <div id="legend">
        <div class="legend-item"><div class="legend-color" style="background:#3572A5"></div> Python</div>
        <div class="legend-item"><div class="legend-color" style="background:#dea584"></div> Rust</div>
        <div class="legend-item"><div class="legend-color" style="background:#00ADD8"></div> Go</div>
        <div class="legend-item"><div class="legend-color" style="background:#3178c6"></div> TypeScript</div>
    </div>
    <script src="https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js"></script>
    <script src="https://cdn.jsdelivr.net/npm/three@0.160.0/examples/js/controls/OrbitControls.js"></script>
    <script>
    (function() {
        const vscode = acquireVsCodeApi();
        const data = ${dataJson};
        const tooltip = document.getElementById('tooltip');

        // Language colors
        const langColors = {
            python: 0x3572A5,
            rust: 0xdea584,
            go: 0x00ADD8,
            typescript: 0x3178c6
        };

        // Scene setup
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x1e1e1e);
        const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(window.innerWidth, window.innerHeight);
        document.body.appendChild(renderer.domElement);

        // Controls
        const controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.05;

        // Lighting
        const ambientLight = new THREE.AmbientLight(0x404040, 2);
        scene.add(ambientLight);
        const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
        directionalLight.position.set(5, 5, 5);
        scene.add(directionalLight);

        // Node meshes
        const nodeMeshes = new Map();
        const nodeData = new Map();
        const radius = 150;

        data.nodes.forEach((node, i) => {
            const angle = (i / data.nodes.length) * Math.PI * 2;
            const x = Math.cos(angle) * radius + (Math.random() - 0.5) * 50;
            const y = (Math.random() - 0.5) * 100;
            const z = Math.sin(angle) * radius + (Math.random() - 0.5) * 50;

            const size = node.type === 'module' ? 8 : 5;
            const geometry = new THREE.SphereGeometry(size, 32, 32);
            const color = langColors[node.language] || 0x666666;
            const material = new THREE.MeshPhongMaterial({
                color: color,
                transparent: true,
                opacity: 0.9,
            });

            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(x, y, z);
            mesh.userData = { node: node };
            scene.add(mesh);
            nodeMeshes.set(node.id, mesh);
            nodeData.set(node.id, { x, y, z, vx: 0, vy: 0, vz: 0 });

            // Pending todo pulse ring (red)
            if (node.status === 'pending') {
                const ringGeometry = new THREE.RingGeometry(size + 2, size + 4, 32);
                const ringMaterial = new THREE.MeshBasicMaterial({
                    color: 0xf44747,
                    transparent: true,
                    opacity: 0.5,
                    side: THREE.DoubleSide,
                });
                const ring = new THREE.Mesh(ringGeometry, ringMaterial);
                ring.position.copy(mesh.position);
                ring.userData = { isRing: true, parent: node.id, ringColor: 'red' };
                scene.add(ring);
            }

            // In-progress ring (yellow)
            if (node.status === 'in_progress') {
                const ringGeometry = new THREE.RingGeometry(size + 2, size + 4, 32);
                const ringMaterial = new THREE.MeshBasicMaterial({
                    color: 0xd7ba7d,
                    transparent: true,
                    opacity: 0.6,
                    side: THREE.DoubleSide,
                });
                const ring = new THREE.Mesh(ringGeometry, ringMaterial);
                ring.position.copy(mesh.position);
                ring.userData = { isRing: true, parent: node.id, ringColor: 'yellow' };
                scene.add(ring);
            }

            // Done node checkmark (using sprite)
            if (node.status === 'done') {
                const canvas = document.createElement('canvas');
                canvas.width = 64;
                canvas.height = 64;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#4ec9b0';
                ctx.font = '48px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('✓', 32, 32);

                const texture = new THREE.CanvasTexture(canvas);
                const spriteMaterial = new THREE.SpriteMaterial({ map: texture });
                const sprite = new THREE.Sprite(spriteMaterial);
                sprite.position.copy(mesh.position);
                sprite.position.x += 10;
                sprite.position.y += 10;
                sprite.scale.set(15, 15, 1);
                scene.add(sprite);
            }
        });

        // Edge lines with relation-based styling
        data.edges.forEach(edge => {
            const fromMesh = nodeMeshes.get(edge.from);
            const toMesh = nodeMeshes.get(edge.to);
            if (!fromMesh || !toMesh) return;

            const points = [
                fromMesh.position.clone(),
                toMesh.position.clone(),
            ];
            const geometry = new THREE.BufferGeometry().setFromPoints(points);

            // Color by relation type
            let color = 0x555555;
            let opacity = 0.6;
            if (edge.relation === 'blocks') {
                color = 0xf44747;
                opacity = 0.8;
            } else if (edge.relation === 'depends') {
                color = 0xd7ba7d;
                opacity = 0.6;
            }
            if (edge.highlight) {
                opacity = 1.0;
            }

            const material = new THREE.LineBasicMaterial({
                color,
                transparent: true,
                opacity,
            });
            const line = new THREE.Line(geometry, material);
            scene.add(line);
        });

        // Camera position
        camera.position.set(0, 100, 300);
        controls.update();

        // Raycaster for mouse interaction
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2();
        let hoveredNode = null;

        function onMouseMove(event) {
            mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
            mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;

            raycaster.setFromCamera(mouse, camera);
            const intersects = raycaster.intersectObjects(Array.from(nodeMeshes.values()));

            if (intersects.length > 0) {
                const mesh = intersects[0].object;
                const node = mesh.userData.node;
                if (hoveredNode !== node) {
                    hoveredNode = node;
                    tooltip.style.display = 'block';
                    tooltip.innerHTML = '<strong>' + node.label + '</strong><br>' +
                        (node.description || 'No description') + '<br>' +
                        '<small>' + node.type + ' • ' + node.language + '</small>';
                }
                tooltip.style.left = (event.clientX + 10) + 'px';
                tooltip.style.top = (event.clientY + 10) + 'px';
            } else {
                hoveredNode = null;
                tooltip.style.display = 'none';
            }
        }

        function onClick(event) {
            raycaster.setFromCamera(mouse, camera);
            const intersects = raycaster.intersectObjects(Array.from(nodeMeshes.values()));
            if (intersects.length > 0) {
                const node = intersects[0].object.userData.node;
                vscode.postMessage({ type: 'nodeClicked', node: node.label });
            }
        }

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('click', onClick);

        // Animation loop
        function animate() {
            requestAnimationFrame(animate);

            // Pulse ring animation
            scene.children.forEach(child => {
                if (child.userData?.isRing) {
                    child.material.opacity = 0.3 + Math.sin(Date.now() * 0.003) * 0.2;
                    child.scale.setScalar(1 + Math.sin(Date.now() * 0.002) * 0.1);
                }
            });

            controls.update();
            renderer.render(scene, camera);
        }
        animate();

        // Handle resize
        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        });

        // Handle data updates
        window.addEventListener('message', event => {
            if (event.data.type === 'updateData') {
                location.reload();
            }
        });
    })();
    </script>
</body>
</html>`;
}
