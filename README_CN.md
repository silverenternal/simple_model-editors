# simple_model-editors

[English](./README.md)

[![CI](https://github.com/silverenternal/simple_model-editors/actions/workflows/ci.yml/badge.svg)](https://github.com/silverenternal/simple_model-editors/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/silverenternal/simple_model-editors)](https://github.com/silverenternal/simple_model-editors/releases)
[![License](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](./packages/vscode/LICENSE)

基于 [simple_model](https://github.com/silverenternal/simple_model) 的 VSCode 扩展 —— 一个 schema 驱动的项目编排器，通过一个 `struct.json` 描述模块、组件和待办事项，使用 bash + jq 工具生成 4 种语言（Python / Rust / Go / TypeScript）的代码，并提供 AI 原生的并行任务队列。

## 功能特性

### 核心功能

- **自动检测**：工作区中存在 `struct.json` 时自动激活
- **命令面板**：提供 31 个命令，分组在 `simple_model:` 下
- **侧边栏树视图**：镜像项目的模块/组件和并行波次队列
- **状态栏**：显示波次进度，检测到漂移时变色警告
- **实时验证**：编辑 `struct.json` 时实时验证（500ms 防抖）
- **自动预检**：AI 工作流命令前自动检查结构哈希并重新生成

### Phase 4 新功能

| 功能 | 优先级 | 描述 |
|------|--------|------|
| 内联徽章 | P0 | 在 struct.json 编辑器中显示 ✓/✗ 实现状态、◯/◐/● 待办状态 |
| 实时架构画布 | P0 | 交互式 d3-force 图形，支持拖拽、搜索、模块过滤 |
| 实时代码预览 | P1 | 编辑 struct.json 时实时预览生成的 Python/Rust/Go/TS 代码 |
| 自动测试面板 | P1 | 领取待办时自动生成 Given/When/Then 测试桩 |
| 预测性时间线 | P2 | 波次进度条，基于历史数据估算剩余时间 |
| 波次完成庆祝 | P2 | 完成波次时显示动画和状态栏闪烁 |
| AI 助手面板 | P3 | 项目感知的问答助手，支持自然语言查询 |
| 3D 依赖图 | P3 | Three.js 力导向图，支持旋转、缩放、悬停提示 |

## 快速开始

### 从 Release 安装（推荐）

1. 从 [Releases](https://github.com/silverenternal/simple_model-editors/releases) 下载最新的 `.vsix` 文件
2. 在 VSCode 中：<kbd>F1</kbd> 或点击菜单 `查看` -> `命令面板...`，输入 `Install from VSIX`，选择下载的 `.vsix` 文件
3. 打开包含 `struct.json` 的文件夹 —— simple_model 活动栏图标自动出现

### 从源码构建

需要 Node.js 20+

```bash
git clone https://github.com/silverenternal/simple_model-editors.git
cd simple_model-editors/packages/vscode
npm install
npm run compile      # 使用 esbuild 打包到 dist/extension.js
npm run package      # 生成 simple-model-vscode-0.1.0.vsix
```

要在开发主机中启动扩展：在 VSCode 中打开 `packages/vscode/` 文件夹，按 <kbd>F5</kbd>。

## 使用方法

### 基本工作流

1. 打开包含 `struct.json` 的工作区，扩展会自动激活
2. 侧边栏出现 simple_model 图标，点击可查看项目结构
3. 使用命令面板（<kbd>F1</kbd>）执行各种操作

### 命令

#### 项目管理

| 命令 | 描述 |
|------|------|
| `simple_model: Init: scaffold struct.json from template…` | 从模板初始化 struct.json |
| `simple_model: Validate struct.json` | 验证 struct.json |
| `simple_model: Plan: dry-run generate` | 计划：干运行生成 |
| `simple_model: Generate: all targets` | 生成：所有目标 |
| `simple_model: Generate: specific target…` | 生成：指定目标 |
| `simple_model: Status: project report` | 状态：项目报告 |

#### AI 工作流

| 命令 | 描述 |
|------|------|
| `simple_model: AI: pick next todo` | AI：选择下一个待办 |
| `simple_model: AI: claim todo…` | AI：领取待办 |
| `simple_model: AI: complete todo…` | AI：完成待办 |
| `simple_model: AI: reset todo…` | AI：重置待办 |
| `simple_model: Explain: component…` | 解释：组件 |
| `simple_model: Pre-flight: regenerate AI context` | 预检：重新生成 AI 上下文 |

#### 检查与修复

| 命令 | 描述 |
|------|------|
| `simple_model: Check: schema drift` | 检查：schema 漂移 |
| `simple_model: Check: lint struct.json` | 检查：lint struct.json |
| `simple_model: Check: imports` | 检查：导入 |
| `simple_model: Check: impl alignment` | 检查：实现对齐 |
| `simple_model: Check: all (imports + impl)` | 检查：全部 |
| `simple_model: Fix: auto-repair lint + drift…` | 修复：自动修复 |
| `simple_model: Migrate: schema version…` | 迁移：schema 版本 |

#### Phase 4 新命令

| 命令 | 描述 |
|------|------|
| `simple_model: Open: Architecture Canvas` | 打开：实时架构画布 |
| `simple_model: Open: Code Preview` | 打开：代码预览 |
| `simple_model: Open: Test Generator` | 打开：测试生成器 |
| `simple_model: Open: AI Companion` | 打开：AI 助手 |
| `simple_model: Open: 3D Dependency Graph` | 打开：3D 依赖图 |
| `simple_model: Toggle: Inline Badges` | 切换：内联徽章 |
| `simple_model: Toggle: Wave Timeline` | 切换：波次时间线 |
| `simple_model: Toggle: Wave Celebrations` | 切换：波次庆祝动画 |

### 侧边栏操作

- 点击 **待办事项**（pending）→ 领取或解释
- 点击 **进行中**（in_progress）→ 完成
- 点击 **已完成**（done）→ 重置
- 点击 **组件** → 解释

### 状态栏

显示格式：`wave 1/4 · 5 pending · 3 in progress · 18 done`

- 绿色：正常同步
- 黄色警告：检测到 struct.json 漂移（点击运行漂移检查）

## 配置

所有设置位于 VSCode 设置中的 `simple_model.*` 下。

| 设置项 | 默认值 | 描述 |
|--------|--------|------|
| `simple_model.bootstrapPath` | `${workspaceFolder}/bootstrap.sh` | bootstrap.sh 路径 |
| `simple_model.structPath` | `${workspaceFolder}/struct.json` | struct.json 路径 |
| `simple_model.structSchemaPath` | `${workspaceFolder}/struct.schema.json` | 验证用 schema 路径 |
| `simple_model.outputDir` | `${workspaceFolder}/generated` | 生成代码输出目录 |
| `simple_model.preflight.enabled` | `true` | AI 命令前自动预检 |
| `simple_model.preflight.onSave` | `true` | 保存 struct.json 时自动预检 |
| `simple_model.preflight.targets` | `agents,context,queue` | 预检重新生成的目标 |
| `simple_model.tree.todoClickAction` | `explain` | 点击待办时的动作 |
| `simple_model.tree.showModules` | `true` | 显示模块分支 |
| `simple_model.tree.showWaves` | `true` | 显示波次分支 |
| `simple_model.statusBar.summaryTemplate` | `wave {current}/{total} · {pending} pending · ...` | 状态栏模板 |
| `simple_model.cli.timeoutMs` | `120000` | bootstrap 超时时间（毫秒） |
| `simple_model.validation.realTime` | `true` | 实时验证 |
| `simple_model.validation.onSave` | `true` | 保存时验证 |
| `simple_model.badges.enabled` | `true` | 启用内联徽章 |
| `simple_model.timeline.enabled` | `true` | 启用波次时间线 |
| `simple_model.celebration.enabled` | `true` | 启用波次庆祝动画 |
| `simple_model.companion.openaiApiKey` | `""` | OpenAI API 密钥（可选） |
| `simple_model.cli.bashPath` | `""` | bash 可执行文件路径。留空自动检测。Windows 上通常为 `C:\Program Files\Git\usr\bin\bash.exe` |

## 架构

```
+-------------------------------+
|       VSCode 编辑器宿主       |
|                               |
|  extension.ts (activate)      |
|     |                         |
|     +-- BootstrapCli          |  生成 bootstrap.sh，解析 JSON
|     +-- StructValidator (ajv) |  实时 + 保存时验证
|     +-- PreflightRunner       |  sha256 + struct_hash 比较
|     +-- AiWatcher             |  FileSystemWatcher (300ms 防抖)
|     |                         |
|     +-- TreeView provider     |  模块 + 波次 + 待办
|     +-- StatusBar item        |  漂移感知的点击目标
|     +-- 31 个命令             |
|     +-- WebView 面板          |
|     +-- BadgePoller           |  内联徽章轮询器
|     +-- TimelineBar           |  预测性波次时间线
|     +-- CelebrationManager    |  波次完成庆祝
+-------------------------------+
             |
             v
+-------------------------------+
|   bootstrap.sh (CLI 表面)     |
|   生成代码 + AI 工件          |
+-------------------------------+
             |
             v
+-------------------------------+
|  $OUTPUT_DIR/ 在工作区中      |
|   .ai/dev_queue.json          |
|   .ai/context.json            |
|   AGENTS.md                   |
|   docs/architecture.html      |
|   <lang>/<module>/<comp>.<ext>|
+-------------------------------+
```

扩展从不直接调用 `generators/*.sh` —— `bootstrap.sh` 是唯一的 CLI 入口点，所有子命令路由由 `bootstrap.sh` 负责。

## 开发

### 仓库结构

```
simple_model-editors/
├── packages/
│   └── vscode/
│       ├── package.json
│       ├── tsconfig.json
│       ├── esbuild.config.mjs
│       └── src/
│           ├── extension.ts
│           ├── cli/             # BootstrapCli、paths、commandIds
│           ├── commands/        # 每个命令面板条目一个文件
│           ├── types/           # specs/*.json 形状的镜像
│           ├── views/
│           │   ├── treeView/    # SimpleModelTreeProvider
│           │   ├── statusBar/   # WaveStatusBar
│           │   ├── webview/     # ArchitecturePanel
│           │   ├── badges/      # 内联徽章 (Phase 4)
│           │   ├── canvas/      # 实时架构画布 (Phase 4)
│           │   ├── preview/     # 实时代码预览 (Phase 4)
│           │   ├── testPanel/   # 自动测试面板 (Phase 4)
│           │   ├── timeline/    # 预测性时间线 (Phase 4)
│           │   ├── celebration/ # 波次庆祝 (Phase 4)
│           │   ├── companion/   # AI 助手 (Phase 4)
│           │   └── graph3d/     # 3D 依赖图 (Phase 4)
│           ├── validation/      # ajv StructValidator
│           ├── preflight/       # PreflightRunner
│           ├── watcher/         # AiWatcher
│           └── util/            # logger、settings、json
├── schemas/
│   └── struct.json              # 项目结构描述文件
├── .github/
│   ├── workflows/
│   │   ├── ci.yml               # PR + push：lint + compile + package
│   │   └── release.yml          # tag v*：完整流水线 + .vsix 上传
│   └── ISSUE_TEMPLATE/
├── CONTRIBUTING.md
├── CODE_OF_CONDUCT.md
└── README.md
```

### 构建命令

| 命令 | 描述 |
|------|------|
| `npm install` | 安装依赖 |
| `npm run compile` | esbuild → `dist/extension.js` |
| `npm run watch` | esbuild 监听模式 |
| `npm run lint` | `tsc --noEmit`（仅类型检查） |
| `npm run package` | 构建 + `@vscode/vsce package` → `.vsix` |
| `npm test` | node:test 运行器（占位符；测试待定） |

### CI / CD

- **CI** 在每次推送到 `master` 和每个 PR 时运行 —— 类型检查 + 编译 + 打包烟雾测试
- **Release** 在每个 `v*` 标签时运行 —— 完整流水线 + 上传 `.vsix` 作为 release 资产

发布新版本：
```bash
git tag -a v0.3.0 -m "v0.3.0: ..."
git push --tags
gh release create v0.3.0 --generate-notes
```

### 编码规范

- TypeScript，2 空格缩进，分号
- 保持依赖最小化 —— 扩展以小体积发布
- 不要提交 `dist/`、`node_modules/` 或 `*.vsix`（已 gitignore）

## 故障排除

### 扩展未激活

确保工作区根目录存在 `struct.json` 文件。

### 验证错误

检查 `struct.json` 是否符合 `struct.schema.json` 定义的 schema。使用 `simple_model: Validate struct.json` 命令查看详细错误。

### bootstrap.sh 超时

如果 bootstrap 命令执行超时，检查 `simple_model.cli.timeoutMs` 设置（默认 120000ms）。确保 `bootstrap.sh` 有执行权限。

### 漂移检测

状态栏显示黄色警告时，表示 `struct.json` 已更改但未重新生成 AI 上下文。点击状态栏或运行 `simple_model: Check: schema drift` 命令。

### Windows 兼容性

在 Windows 上运行时，某些 bash 功能（如进程替换 `<(...)`）可能不工作。如果遇到 `/proc/` 相关错误：

1. **推荐方案**：使用 WSL（Windows Subsystem for Linux）
2. **备选方案**：配置 `simple_model.cli.bashPath` 指向 Git Bash
3. **限制**：某些功能可能在 Windows 上受限

```
Windows limitation: bash process substitution (<(...)) not supported.
Consider using WSL (Windows Subsystem for Linux) for full compatibility.
```

## 贡献

参见 [CONTRIBUTING.md](./CONTRIBUTING.md) 了解开发设置。Bug 报告和功能请求使用 `.github/ISSUE_TEMPLATE/` 中的模板。

## 行为准则

参见 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。

## 许可证

Apache 2.0。参见 [LICENSE](./packages/vscode/LICENSE)。

## 相关项目

- [simple_model](https://github.com/silverenternal/simple_model) — 本扩展包装的编排器
- [simple_model specs](https://github.com/silverenternal/simple_model/tree/main/specs) — 每个命令输出的 JSON Schema 契约
