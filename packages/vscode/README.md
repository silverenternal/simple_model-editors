# simple_model for VSCode

> Schema-driven project orchestrator for VSCode. One `struct.json` describes your modules, components, and AI workflow — the extension handles the rest.

---

## Features

### 📋 Project Dashboard

Rich sidebar dashboard with real-time project overview, wave timeline, task kanban board, dependency graph, and AI task recommendations.

### 🌳 Sidebar Tree

Modules, waves (parallel AI task queues), and todos at a glance. Click any todo to claim, complete, or reset it.

### ✅ Live Validation

`struct.json` is validated against `struct.schema.json` as you type (500ms debounce). Errors surface in the Problems panel.

### 🚀 Auto Pre-flight

Automatically regenerates `.ai/` context before AI workflow commands if `struct.json` has changed.

### ⚡ 23 Commands

| Category | Commands |
|----------|----------|
| **Project** | Init, Validate, Generate all/specific, Status report |
| **AI Workflow** | Pick next todo, Claim, Complete, Reset, Explain component |
| **Inspection** | Drift check, Lint check, Import check, Impl alignment |
| **Panels** | Architecture Canvas, 3D Dependency Graph, Code Preview, AI Companion |

### 📊 Status Bar

Shows wave progress: `wave 1/4 · 5 pending · 3 in progress · 18 done`. Turns yellow on drift.

---

## Installation

1. Download the latest `.vsix` from [Releases](https://github.com/silverenternal/simple_model-editors/releases)
2. `Ctrl+Shift+P` → **Extensions: Install from VSIX...** → select the file
3. Open a folder containing `struct.json`

---

## Quick Start

1. Open a workspace containing `struct.json`
2. Click the simple_model icon in the Activity Bar
3. Explore the Dashboard — overview, timeline, kanban, graph
4. Use `Ctrl+Shift+P` → `simple_model:` to run commands

---

## Configuration

All settings under `simple_model.*` (`Ctrl+,`):

| Setting | Default | Description |
|---------|---------|-------------|
| `structPath` | `${workspaceFolder}/struct.json` | Path to project descriptor |
| `bootstrapPath` | `${workspaceFolder}/bootstrap.sh` | Path to bootstrap.sh |
| `outputDir` | `${workspaceFolder}/generated` | Output directory |
| `preflight.enabled` | `true` | Auto pre-flight before AI commands |
| `cli.timeoutMs` | `120000` | CLI timeout (ms) |

---

## Requirements

- VSCode 1.85+
- bash in PATH (for bootstrap.sh)

---

## License

[Apache 2.0](https://github.com/silverenternal/simple_model-editors/blob/master/packages/vscode/LICENSE)
