# simple_model-editors

[中文](./README_CN.md)

[![CI](https://github.com/silverenternal/simple_model-editors/actions/workflows/ci.yml/badge.svg)](https://github.com/silverenternal/simple_model-editors/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/silverenternal/simple_model-editors)](https://github.com/silverenternal/simple_model-editors/releases)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](./packages/vscode/LICENSE)

Editor integrations for [simple_model](https://github.com/silverenternal/simple_model) — a schema-driven project orchestrator where one `struct.json` describes modules, components, and todos, and bash + jq tools generate code in 4 languages (Python / Rust / Go / TypeScript) and an AI-native parallel task queue.

## Features

### Core Features

- **Auto-detection**: Activates automatically when `struct.json` exists in workspace
- **Command Palette**: 31 commands grouped under `simple_model:`
- **Sidebar tree**: Mirrors project modules/components and parallel wave queue
- **Status bar**: Shows wave progress, turns warning color on drift
- **Live validation**: Validates `struct.json` as you type (500ms debounce)
- **Auto pre-flight**: Checks struct hash before AI workflow commands

### Phase 4 Features

| Feature | Priority | Description |
|---------|----------|-------------|
| Inline Badges | P0 | ✓/✗ implementation status, ◯/◐/● todo status in struct.json editor |
| Live Canvas | P0 | Interactive d3-force graph with drag, search, module filters |
| Real-Time Preview | P1 | Preview generated Python/Rust/Go/TS code while editing struct.json |
| Auto Test Panel | P1 | Generate Given/When/Then test stubs when claiming a todo |
| Predictive Timeline | P2 | Wave progress bar with time estimates based on history |
| Wave Celebration | P2 | Animation and status bar flash on wave completion |
| AI Companion | P3 | Project-aware Q&A assistant with natural language queries |
| 3D Dependency Graph | P3 | Three.js force-directed graph with rotate, zoom, hover tooltips |

## Quick Start

### Install from Release (Recommended)

1. Download the latest `.vsix` from [Releases](https://github.com/silverenternal/simple_model-editors/releases).
2. In VSCode: <kbd>F1</kbd> or `View` -> `Command Palette...`, type `Install from VSIX`, select the file.
3. Open a folder containing `struct.json` — the simple_model activity-bar icon appears automatically.

### Build from Source

Requires Node.js 20+

```bash
git clone https://github.com/silverenternal/simple_model-editors.git
cd simple_model-editors/packages/vscode
npm install
npm run compile      # bundles to dist/extension.js via esbuild
npm run package      # produces simple-model-vscode-0.1.0.vsix
```

To launch the extension in a dev host: open `packages/vscode/` in VSCode and press <kbd>F5</kbd>.

## Usage

### Basic Workflow

1. Open a workspace containing `struct.json`, the extension activates automatically
2. The simple_model icon appears in the sidebar, click to view project structure
3. Use the Command Palette (<kbd>F1</kbd>) to execute operations

### Commands

#### Project Management

| Command | Description |
|---------|-------------|
| `simple_model: Init: scaffold struct.json from template…` | Init struct.json from template |
| `simple_model: Validate struct.json` | Validate struct.json |
| `simple_model: Plan: dry-run generate` | Plan: dry-run generate |
| `simple_model: Generate: all targets` | Generate: all targets |
| `simple_model: Generate: specific target…` | Generate: specific target |
| `simple_model: Status: project report` | Status: project report |

#### AI Workflow

| Command | Description |
|---------|-------------|
| `simple_model: AI: pick next todo` | AI: pick next todo |
| `simple_model: AI: claim todo…` | AI: claim todo |
| `simple_model: AI: complete todo…` | AI: complete todo |
| `simple_model: AI: reset todo…` | AI: reset todo |
| `simple_model: Explain: component…` | Explain: component |
| `simple_model: Pre-flight: regenerate AI context` | Pre-flight: regenerate AI context |

#### Check & Fix

| Command | Description |
|---------|-------------|
| `simple_model: Check: schema drift` | Check: schema drift |
| `simple_model: Check: lint struct.json` | Check: lint struct.json |
| `simple_model: Check: imports` | Check: imports |
| `simple_model: Check: impl alignment` | Check: impl alignment |
| `simple_model: Check: all (imports + impl)` | Check: all |
| `simple_model: Fix: auto-repair lint + drift…` | Fix: auto-repair |
| `simple_model: Migrate: schema version…` | Migrate: schema version |

#### Phase 4 Commands

| Command | Description |
|---------|-------------|
| `simple_model: Open: Architecture Canvas` | Open: Architecture Canvas |
| `simple_model: Open: Code Preview` | Open: Code Preview |
| `simple_model: Open: Test Generator` | Open: Test Generator |
| `simple_model: Open: AI Companion` | Open: AI Companion |
| `simple_model: Open: 3D Dependency Graph` | Open: 3D Dependency Graph |
| `simple_model: Toggle: Inline Badges` | Toggle: Inline Badges |
| `simple_model: Toggle: Wave Timeline` | Toggle: Wave Timeline |
| `simple_model: Toggle: Wave Celebrations` | Toggle: Wave Celebrations |

### Sidebar Actions

- Click **pending todo** → claim or explain
- Click **in-progress todo** → complete
- Click **done todo** → reset
- Click **component** → explain

### Status Bar

Format: `wave 1/4 · 5 pending · 3 in progress · 18 done`

- Green: in sync
- Yellow warning: struct.json drift detected (click to run drift check)

## Configuration

All settings live under `simple_model.*` in VSCode settings.

| Setting | Default | Purpose |
|---------|---------|---------|
| `simple_model.bootstrapPath` | `${workspaceFolder}/bootstrap.sh` | Path to bootstrap.sh |
| `simple_model.structPath` | `${workspaceFolder}/struct.json` | Path to your project descriptor |
| `simple_model.structSchemaPath` | `${workspaceFolder}/struct.schema.json` | Path to schema for validation |
| `simple_model.outputDir` | `${workspaceFolder}/generated` | Where `.ai/`, `.bootstrap/`, generated code land |
| `simple_model.preflight.enabled` | `true` | Auto-regenerate `.ai/` before AI commands |
| `simple_model.preflight.onSave` | `true` | Run pre-flight on `struct.json` save |
| `simple_model.preflight.targets` | `agents,context,queue` | What pre-flight regenerates |
| `simple_model.tree.todoClickAction` | `explain` | What clicking a pending todo does |
| `simple_model.tree.showModules` | `true` | Show the Modules branch in the tree |
| `simple_model.tree.showWaves` | `true` | Show the Waves branch in the tree |
| `simple_model.statusBar.summaryTemplate` | `wave {current}/{total} · {pending} pending · ...` | Status bar template |
| `simple_model.cli.timeoutMs` | `120000` | Kill bootstrap if it hangs |
| `simple_model.validation.realTime` | `true` | Live diagnostics as you edit |
| `simple_model.validation.onSave` | `true` | Re-validate on `struct.json` save |
| `simple_model.badges.enabled` | `true` | Enable inline badges |
| `simple_model.timeline.enabled` | `true` | Enable wave timeline |
| `simple_model.celebration.enabled` | `true` | Enable wave celebration animations |
| `simple_model.companion.openaiApiKey` | `""` | OpenAI API key for AI Companion (optional) |
| `simple_model.cli.bashPath` | `""` | Path to bash executable. Leave empty to auto-detect. On Windows, typically `C:\Program Files\Git\usr\bin\bash.exe` |

## Architecture

```
+-------------------------------+
|       VSCode editor host      |
|                               |
|  extension.ts (activate)      |
|     |                         |
|     +-- BootstrapCli          |  spawn bootstrap.sh, parse JSON
|     +-- StructValidator (ajv) |  live + on-save
|     +-- PreflightRunner       |  sha256 + struct_hash compare
|     +-- AiWatcher             |  FileSystemWatcher (300ms debounce)
|     |                         |
|     +-- TreeView provider     |  modules + waves + todos
|     +-- StatusBar item        |  drift-aware click target
|     +-- 31 commands           |
|     +-- WebView panels        |
|     +-- BadgePoller           |  inline badge poller
|     +-- TimelineBar           |  predictive wave timeline
|     +-- CelebrationManager    |  wave completion celebration
+-------------------------------+
             |
             v
+-------------------------------+
|   bootstrap.sh (CLI surface)  |
|   generates code + AI artifacts|
+-------------------------------+
             |
             v
+-------------------------------+
|  $OUTPUT_DIR/  in workspace   |
|   .ai/dev_queue.json          |
|   .ai/context.json            |
|   AGENTS.md                   |
|   docs/architecture.html      |
|   <lang>/<module>/<comp>.<ext>|
+-------------------------------+
```

The extension never spawns `generators/*.sh` directly — `bootstrap.sh` is the only CLI entry point, and all subcommand routing is `bootstrap.sh`'s responsibility.

## Development

### Repo Layout

```
simple_model-editors/
├── packages/
│   └── vscode/
│       ├── package.json
│       ├── tsconfig.json
│       ├── esbuild.config.mjs
│       └── src/
│           ├── extension.ts
│           ├── cli/             # BootstrapCli, paths, commandIds
│           ├── commands/        # one file per Command Palette entry
│           ├── types/           # mirrors of specs/*.json shapes
│           ├── views/
│           │   ├── treeView/    # SimpleModelTreeProvider
│           │   ├── statusBar/   # WaveStatusBar
│           │   ├── webview/     # ArchitecturePanel
│           │   ├── badges/      # Inline Badges (Phase 4)
│           │   ├── canvas/      # Live Canvas (Phase 4)
│           │   ├── preview/     # Real-Time Preview (Phase 4)
│           │   ├── testPanel/   # Auto Test Panel (Phase 4)
│           │   ├── timeline/    # Predictive Timeline (Phase 4)
│           │   ├── celebration/ # Wave Celebration (Phase 4)
│           │   ├── companion/   # AI Companion (Phase 4)
│           │   └── graph3d/     # 3D Dependency Graph (Phase 4)
│           ├── validation/      # ajv StructValidator
│           ├── preflight/       # PreflightRunner
│           ├── watcher/         # AiWatcher
│           └── util/            # logger, settings, json
├── schemas/
│   └── struct.json              # Project structure descriptor
├── .github/
│   ├── workflows/
│   │   ├── ci.yml               # PR + push: lint + compile + package
│   │   └── release.yml          # tag v*: full pipeline + .vsix upload
│   └── ISSUE_TEMPLATE/
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── README.md
```

### Build Pipeline

| Command | Purpose |
|---------|---------|
| `npm install` | Install deps |
| `npm run compile` | esbuild → `dist/extension.js` |
| `npm run watch` | esbuild watch mode |
| `npm run lint` | `tsc --noEmit` (type check only) |
| `npm run package` | Build + `@vscode/vsce package` → `.vsix` |
| `npm test` | node:test runner (placeholder; tests TBD) |

### CI / CD

- **CI** runs on every push to `master` and every PR — type check + compile + package smoke build.
- **Release** runs on every `v*` tag — full pipeline + uploads `.vsix` as a release asset. To cut a release:
  ```bash
  git tag -a v0.3.0 -m "v0.3.0: ..."
  git push --tags
  gh release create v0.3.0 --generate-notes
  ```

### Coding Style

- TypeScript, 2-space indent, semicolons
- Keep dependencies minimal — this extension ships with a tiny footprint
- Don't commit `dist/`, `node_modules/`, or `*.vsix` (already gitignored)

## Troubleshooting

### Extension Not Activating

Make sure `struct.json` exists in the workspace root directory.

### Validation Errors

Check if `struct.json` conforms to the schema defined in `struct.schema.json`. Use `simple_model: Validate struct.json` command to see detailed errors.

### bootstrap.sh Timeout

If bootstrap commands timeout, check `simple_model.cli.timeoutMs` setting (default 120000ms). Make sure `bootstrap.sh` has execute permissions.

### Drift Detection

When the status bar shows a yellow warning, it means `struct.json` has changed but AI context hasn't been regenerated. Click the status bar or run `simple_model: Check: schema drift` command.

### Windows Compatibility

On Windows, some bash features (like process substitution `<(...)`) may not work. If you encounter `/proc/` errors:

1. **Recommended**: Use WSL (Windows Subsystem for Linux)
2. **Alternative**: Configure `simple_model.cli.bashPath` to point to Git Bash
3. **Limitation**: Some features may be restricted on Windows

```
Windows limitation: bash process substitution (<(...)) not supported.
Consider using WSL (Windows Subsystem for Linux) for full compatibility.
```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for dev setup. Bug reports and feature requests use the templates in `.github/ISSUE_TEMPLATE/`.

## Code of Conduct

See [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## License

Apache 2.0. See [LICENSE](./packages/vscode/LICENSE).

## Related

- [simple_model](https://github.com/silverenternal/simple_model) — the orchestrator this extension wraps.
- [simple_model specs](https://github.com/silverenternal/simple_model/tree/main/specs) — JSON Schema contracts for every command output.
