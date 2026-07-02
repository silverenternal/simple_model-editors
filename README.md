# simple_model for VSCode

[![CI](https://github.com/silverenternal/simple_model-editors/actions/workflows/ci.yml/badge.svg)](https://github.com/silverenternal/simple_model-editors/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/silverenternal/simple_model-editors?include_prereleases)](https://github.com/silverenternal/simple_model-editors/releases)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](./packages/vscode/LICENSE)

> Schema-driven project orchestrator for VSCode. One `struct.json` describes your modules, components, and AI workflow — the extension handles the rest.

[English](./README.md) | [中文](./README_CN.md)

---

## Features

### 📋 Project Dashboard

A rich sidebar dashboard with real-time project overview, wave timeline, task kanban board, dependency graph, and AI task recommendations — all powered by React.

### 🌳 Sidebar Tree

Modules, waves (parallel AI task queues), and todos at a glance. Click any todo to claim, complete, or reset it.

### ✅ Live Validation

`struct.json` is validated against `struct.schema.json` as you type (500ms debounce). Errors surface in the Problems panel immediately.

### 🚀 Auto Pre-flight

Before any AI workflow command, the extension automatically regenerates `.ai/` context if `struct.json` has changed — no stale state.

### ⚡ 23 Commands

All accessible from the Command Palette (`Ctrl+Shift+P`):

| Category | Commands |
|----------|----------|
| **Project** | Init, Validate, Generate all/specific, Status report |
| **AI Workflow** | Pick next todo, Claim, Complete, Reset, Explain component |
| **Inspection** | Drift check, Lint check, Import check, Impl alignment |
| **Panels** | Architecture Canvas, 3D Dependency Graph, Code Preview, AI Companion |

### 📊 Status Bar

Shows wave progress at a glance: `wave 1/4 · 5 pending · 3 in progress · 18 done`. Turns yellow when `struct.json` drifts from the AI context.

---

## Installation

### From VSIX

1. Download the latest `.vsix` from [Releases](https://github.com/silverenternal/simple_model-editors/releases)
2. Open VSCode → `Ctrl+Shift+P` → **Extensions: Install from VSIX...** → select the file
3. Open a folder containing `struct.json` — the sidebar icon appears automatically

### From Source

```bash
git clone https://github.com/silverenternal/simple_model-editors.git
cd simple_model-editors/packages/vscode
npm install
npm run compile
# Press F5 to launch Extension Development Host
```

---

## Quick Start

1. **Open a workspace** containing `struct.json`
2. **Click the simple_model icon** in the Activity Bar (left sidebar)
3. **Explore the Dashboard** — overview, timeline, kanban, dependency graph
4. **Use the Command Palette** (`Ctrl+Shift+P` → `simple_model:`) to run commands
5. **Pick a todo** → claim it → edit code → complete it

---

## Configuration

All settings under `simple_model.*` in VSCode Settings (`Ctrl+,`):

| Setting | Default | Description |
|---------|---------|-------------|
| `structPath` | `${workspaceFolder}/struct.json` | Path to project descriptor |
| `bootstrapPath` | `${workspaceFolder}/bootstrap.sh` | Path to bootstrap.sh |
| `structSchemaPath` | `${workspaceFolder}/struct.schema.json` | Path to validation schema |
| `outputDir` | `${workspaceFolder}/generated` | Output directory for generated files |
| `preflight.enabled` | `true` | Auto-regenerate `.ai/` before AI commands |
| `preflight.onSave` | `true` | Run pre-flight on struct.json save |
| `cli.timeoutMs` | `120000` | CLI timeout in milliseconds |
| `cli.bashPath` | `""` | Path to bash (auto-detected if empty) |

---

## Requirements

- **VSCode** 1.85 or newer
- **Node.js** 20+ (for building from source)
- **bash** available in PATH (for `bootstrap.sh`)

---

## Architecture

```
extension.ts
  ├── DashboardProvider    → postMessage → React(App.tsx)
  ├── SimpleModelTreeProvider → sidebar tree
  ├── BootstrapCli         → spawn bootstrap.sh
  ├── StructValidator      → ajv-backed live validation
  ├── PreflightRunner      → sha256 struct hash comparison
  └── AiWatcher            → FileSystemWatcher on .ai/
```

The extension wraps `bootstrap.sh` as its sole CLI entry point — it never spawns `generators/*.sh` directly.

---

## Development

```bash
cd packages/vscode
npm install              # install extension deps
cd webview && npm install && cd ..  # install webview deps
npm run compile          # build extension + webview
npm run watch            # watch mode
npm run package          # build .vsix
npm run lint             # type check
```

Press `F5` in VSCode to launch the Extension Development Host.

### CI/CD

- **CI** runs on every push to `master` and every PR
- **Release** runs on `v*` tags → builds + uploads `.vsix` to GitHub Releases

```bash
git tag -a v0.3.0 -m "v0.3.0"
git push --tags
```

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Icon not appearing | Reload window (`Ctrl+Shift+P` → Reload Window) |
| Extension not activating | Ensure `struct.json` exists in workspace root |
| Validation errors | Run `simple_model: Validate struct.json` for details |
| Bootstrap timeout | Increase `simple_model.cli.timeoutMs` |
| Drift warning | Click status bar or run `simple_model: Check: schema drift` |
| Windows bash errors | Use WSL or set `simple_model.cli.bashPath` to Git Bash |

---

## License

[Apache 2.0](./packages/vscode/LICENSE)

## Related

- [simple_model](https://github.com/silverenternal/simple_model) — the orchestrator this extension wraps
- [simple_model specs](https://github.com/silverenternal/simple_model/tree/main/specs) — JSON Schema contracts
