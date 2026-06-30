# simple_model — VSCode extension

VSCode extension for [simple_model](https://github.com/silverenternal/simple_model): a schema-driven project orchestrator. Read `struct.json`, generate code in 4 languages, manage AI workflow todos — all from inside VSCode.

![simple_model icon](https://img.shields.io/badge/simple__model-v0.1.0-001f5c)

## Features

- **Activity-bar view** — sidebar tree showing project status, waves (parallel AI tasks), modules, components, and todos. Click any todo to claim/complete/reset.
- **Status bar** — left-side item showing `wave 1/4 · 5 pending · 3 in progress · 18 done`. Turns warning color when `struct.json` drifts.
- **Live validation** — your `struct.json` is validated against `struct.schema.json` as you type (ajv-backed, 500 ms debounce). Errors surface in the Problems panel.
- **Auto pre-flight** — before any AI workflow command (`next`/`claim`/`complete`/`reset`), the extension re-runs `--target agents,context,queue` if `struct.json` has changed since the last run.
- **Command Palette** (15 commands): `init from template`, `validate`, `plan (dry-run)`, `generate all / specific target`, `status report`, `next / claim / complete / reset todo`, `explain component`, `open AGENTS.md / dev_queue.md`, `pre-flight`, `refresh tree`.
- **Hover** — hover a component name in `struct.json` for description, exports, imports, todo counts, and a one-click "Claim" link.
- **Editor context menu** — right-click `struct.json` to validate / plan / explain.

## Install

### From VSIX (recommended for now)

1. Download `simple_model-0.1.0.vsix` from the latest [release](https://github.com/silverenternal/simple_model/releases).
2. In VSCode: `Cmd+Shift+P` → "Extensions: Install from VSIX…" → pick the file.
3. Open a folder containing `struct.json` — the simple_model activity-bar icon appears.

### From source (dev)

```bash
cd packages/vscode
npm install
npm run compile         # bundles to dist/extension.js
# Press F5 in VSCode to launch the Extension Development Host
```

## Configuration

Open VSCode settings (`Cmd+,`) → search "simple_model":

| Setting | Default | Description |
|---|---|---|
| `simple_model.bootstrapPath` | `${workspaceFolder}/bootstrap.sh` | Path to bootstrap.sh |
| `simple_model.structPath` | `${workspaceFolder}/struct.json` | Path to your project descriptor |
| `simple_model.structSchemaPath` | `${workspaceFolder}/struct.schema.json` | Path to schema for validation |
| `simple_model.outputDir` | `${workspaceFolder}/generated` | Where `.ai/`, `.bootstrap/`, code generators land |
| `simple_model.preflight.enabled` | `true` | Master switch for auto pre-flight |
| `simple_model.preflight.onSave` | `true` | Run pre-flight on `struct.json` save |
| `simple_model.preflight.targets` | `agents,context,queue` | What pre-flight regenerates |
| `simple_model.tree.todoClickAction` | `explain` | What clicking a pending todo does |
| `simple_model.tree.showModules` | `true` | Show the Modules branch |
| `simple_model.tree.showWaves` | `true` | Show the Waves branch |
| `simple_model.statusBar.summaryTemplate` | `wave {current}/{total} · {pending} pending · {in_progress} in progress · {done} done` | Status bar template |
| `simple_model.cli.timeoutMs` | `120000` | Kill bootstrap if it hangs |
| `simple_model.validation.realTime` | `true` | Live diagnostics toggle |
| `simple_model.validation.onSave` | `true` | Save-time diagnostics toggle |

## Usage example

1. Open a folder containing `struct.json` (e.g. clone [simple_model](https://github.com/silverenternal/simple_model) and open it).
2. Open the simple_model activity-bar view (click the project icon in the left sidebar).
3. Click "Status" or any todo in the tree.
4. Run "simple_model: Generate all targets" from the Command Palette.
5. Click "AI: Pick next todo" → "Claim".
6. Edit the generated code in `generated/<lang>/<module>/<comp>.<ext>`.
7. Run "AI: Complete todo" with a summary.
8. The status bar updates, the tree refreshes.

## Project layout (this package)

```
packages/vscode/
├── package.json
├── tsconfig.json
├── esbuild.config.mjs        # bundler config
├── .vscodeignore
├── README.md
├── src/
│   ├── extension.ts          # activate() / deactivate()
│   ├── cli/
│   │   ├── bootstrapCli.ts   # spawn wrapper, JSON parsing, timeout
│   │   ├── paths.ts          # workspace path resolution
│   │   └── commandIds.ts
│   ├── types/                # mirrors of specs/*.json shapes
│   │   ├── bootstrapResult.ts
│   │   ├── lifecycle.ts
│   │   ├── state.ts
│   │   ├── devQueue.ts
│   │   └── explain.ts
│   ├── views/
│   │   ├── treeView/simpleModelTreeProvider.ts
│   │   └── statusBar/waveStatusBar.ts
│   ├── validation/structValidator.ts   # ajv-backed live diagnostics
│   ├── preflight/preflightRunner.ts   # auto-regen .ai/ before AI commands
│   ├── watcher/aiWatcher.ts           # FileSystemWatcher for .ai/ + struct.json
│   ├── commands/                       # one file per Command Palette entry
│   │   ├── index.ts
│   │   ├── initProject.ts
│   │   ├── validateStruct.ts
│   │   ├── planGenerate.ts
│   │   ├── generateAll.ts
│   │   ├── generateTarget.ts
│   │   ├── statusReport.ts
│   │   ├── nextTodo.ts
│   │   ├── claimTodo.ts
│   │   ├── completeTodo.ts
│   │   ├── resetTodo.ts
│   │   ├── explainComponent.ts
│   │   ├── openAgentsMd.ts
│   │   ├── openDevQueue.ts
│   │   ├── refreshTree.ts
│   │   └── runPreFlight.ts
│   └── util/
│       ├── logger.ts
│       ├── settings.ts       # typed config accessor
│       └── json.ts           # safe parse + sha256
└── schemas/struct.schema.json (symlink or copy from upstream)
```

## Build & release

```bash
npm install
npm run compile       # one-shot
npm run watch         # rebuild on save
npm run package       # build + vsce package → simple_model-0.1.0.vsix
```

## Architecture notes

- **Single CLI surface**: this extension wraps `bootstrap.sh` only. It never spawns `generators/*.sh` directly — all subcommand routing is `bootstrap.sh`'s job.
- **Always pass `--json`**: the extension never relies on a TTY. For commands that don't have `--json` (`--fix`, `--migrate`), output is captured as text and shown in an OutputChannel.
- **No state in VSCode**: all state lives in the project's `.ai/` and `.bootstrap/` directories. The extension is a thin view over the CLI.
- **ajv embedded**: 150 KB. No external runtime dependency required.

## Status

Phase 1 + 2 complete (MVP + AI workflow):

- Phase 1: scaffold, BootstrapCli, validation, TreeView (Waves branch), status bar, 11 commands
- Phase 2: pre-flight, file watcher, AI workflow commands (next/claim/complete/reset), Hover

Phase 3 (deferred):

- WebView for `docs/architecture.html` (asset rewriter + CSP + message protocol)
- `driftCheck`/`lintCheck`/`fixAll`/`checkImports`/`checkImpl`/`checkAll`/`migrateSchema` commands
- Marketplace publish

## License

Apache 2.0