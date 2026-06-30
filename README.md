# simple_model-editors

Editor integrations for [simple_model](https://github.com/silverenternal/simple_model) — a schema-driven project orchestrator where one `struct.json` describes modules, components, and todos, and bash + jq tools generate code in 4 languages (Python / Rust / Go / TypeScript) and an AI-native parallel task queue.

This monorepo hosts the editor packages. Today there is one:

## Packages

| Package | Description | Status |
|---|---|---|
| [`packages/vscode/`](./packages/vscode/) | VSCode extension. Wraps every `bootstrap.sh` subcommand, runs live `struct.schema.json` validation (ajv-backed), shows a sidebar tree with modules + waves + todos, surfaces drift / lint / fix / schema-check results, and renders the generated `docs/architecture.html` inside VSCode. | v0.2.0 — 23 commands, 1 tree view, drift-aware status bar |

## What the extension does

1. **Detects** `struct.json` in your workspace and activates automatically.
2. **Command Palette** surfaces 23 commands, grouped under `simple_model:` — `init from template`, `validate`, `plan (dry-run)`, `generate all / specific target`, `status report`, `next / claim / complete / reset todo`, `explain component`, `drift / lint / fix`, `check imports / impl / all`, `migrate schema`, `open architecture SPA`, and more.
3. **Sidebar tree** mirrors the project's modules / components and the parallel wave queue from `.ai/dev_queue.json`. Click a pending todo to claim it, an in-progress todo to complete it, a done todo to reset it.
4. **Status bar** shows `wave 1/4 · 5 pending · 3 in progress · 18 done`. Background turns warning color when `struct.json` has drifted from `.bootstrap/state.json::struct_hash`.
5. **Live validation** — your `struct.json` is validated against `struct.schema.json` as you type (500 ms debounce), with errors and warnings surfacing in the Problems panel.
6. **Auto pre-flight** — before any AI workflow command, the extension checks the struct hash and re-runs `--target agents,context,queue` if `struct.json` has changed. Output streams to the OutputChannel so you can see what ran.
7. **Architecture WebView** — render the generated `docs/architecture.html` (a self-contained Mermaid SPA produced by `bootstrap.sh --target viz`) in a VSCode panel with a CSP that allows the Mermaid CDN. Clicking a component node in the diagram can navigate to its definition in `struct.json`.
8. **Drift-aware click target** — the status bar click routes to `driftCheck` when there's drift, or `statusReport` when everything is in sync.

## Quick start

### Install from release (recommended)

1. Download the latest `.vsix` from [Releases](https://github.com/silverenternal/simple_model-editors/releases).
2. In VSCode: `Cmd+Shift+P` → "Extensions: Install from VSIX" → pick the file.
3. Open a folder containing `struct.json` — the simple_model activity-bar icon appears automatically.

### Build from source

Requires Node 20.

```bash
git clone https://github.com/silverenternal/simple_model-editors.git
cd simple_model-editors/packages/vscode
npm install
npm run compile      # bundles to dist/extension.js via esbuild
npm run package      # produces simple-model-vscode-0.1.0.vsix
```

To launch the extension in a dev host: open `packages/vscode/` in VSCode and press F5.

## Configuration

All settings live under `simple_model.*` in VSCode settings. The most useful ones:

| Setting | Default | Purpose |
|---|---|---|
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
| `simple_model.statusBar.summaryTemplate` | `wave {current}/{total} · {pending} pending · {in_progress} in progress · {done} done` | Status bar template |
| `simple_model.cli.timeoutMs` | `120000` | Kill bootstrap if it hangs |
| `simple_model.validation.realTime` | `true` | Live diagnostics as you edit |
| `simple_model.validation.onSave` | `true` | Re-validate on `struct.json` save |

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
|     +-- AiWatcher             |  FileSystemWatcher (300 ms debounce)
|     |                         |
|     +-- TreeView provider     |  modules + waves + todos
|     +-- StatusBar item        |  drift-aware click target
|     +-- 23 commands           |
|     +-- WebView (architecture)|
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

### Repo layout

```
simple_model-editors/
├── packages/
│   └── vscode/
│       ├── package.json
│       ├── tsconfig.json
│       ├── esbuild.config.mjs
│       ├── README.md           # package-level docs
│       ├── LICENSE
│       ├── schemas/
│       │   └── struct.schema.json
│       └── src/
│           ├── extension.ts
│           ├── cli/             # BootstrapCli, paths, commandIds
│           ├── commands/        # one file per Command Palette entry
│           ├── types/           # mirrors of specs/*.json shapes
│           ├── views/
│           │   ├── treeView/    # SimpleModelTreeProvider
│           │   ├── statusBar/   # WaveStatusBar
│           │   └── webview/     # ArchitecturePanel (Phase 3)
│           ├── validation/      # ajv StructValidator
│           ├── preflight/       # PreflightRunner
│           ├── watcher/         # AiWatcher
│           └── util/            # logger, settings, json
├── .github/
│   ├── workflows/
│   │   ├── ci.yml              # PR + push: lint + compile + package
│   │   └── release.yml         # tag v*: full pipeline + .vsix upload
│   └── ISSUE_TEMPLATE/
│       ├── bug_report.md
│       └── feature_request.md
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── README.md
```

### Build pipeline

| Command | Purpose |
|---|---|
| `npm install` | Install deps |
| `npm run compile` | esbuild → `dist/extension.js` |
| `npm run watch` | esbuild watch mode |
| `npm run lint` | `tsc --noEmit` (type check only) |
| `npm run package` | Build + `vsce package` → `.vsix` |
| `npm test` | node:test runner (placeholder; tests TBD) |

### CI / CD

- **CI** runs on every push to `master` and every PR — type check + compile + package smoke build.
- **Release** runs on every `v*` tag — full pipeline + uploads `.vsix` as a release asset. To cut a release:
  ```bash
  git tag -a v0.3.0 -m "v0.3.0: ..."
  git push --tags
  gh release create v0.3.0 --generate-notes
  ```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for dev setup. Bug reports and feature requests use the templates in `.github/ISSUE_TEMPLATE/`.

## Code of conduct

See [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## License

Apache 2.0. See [LICENSE](./packages/vscode/LICENSE).

## Related

- [simple_model](https://github.com/silverenternal/simple_model) — the orchestrator this extension wraps.
- [simple_model specs](https://github.com/silverenternal/simple_model/tree/main/specs) — JSON Schema contracts for every command output.