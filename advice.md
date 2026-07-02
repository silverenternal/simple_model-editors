插件进化方向：让人眼前一亮的 8 个功能

  我们现在的插件是"包装 CLI 命令"——好用但不出彩。下面是能让用户说 "卧槽" 的方向：

  ---
  1. Live Architecture Canvas（实时架构画布）

  不是静态 Mermaid，是个真·交互画布

  打开侧边栏的 Canvas 视图：
  - 模块 = 节点盒子，颜色按 language 着色（Python 蓝 / Rust 橙 / Go 青 / TypeScript 紫）
  - import 关系 = 曲线（贝塞尔），有依赖冲突时变红
  - pending todo = 节点上的脉冲圆环
  - 拖拽节点重新排布，自动保存布局
  - 顶部搜索框 + 按模块过滤

  实现：用 VSCode WebView + d3-force 或 vis-network。组件代码全在 WebView 里，每次 struct.json 改动通过 postMessage 推送更新（不需要重新生成
  architecture.html）。

  ---
  2. AI Companion Panel（AI 助手面板）

  不是聊天框，是"懂你这个项目"的助手

  打开后是个类似 Cursor 的侧边面板：
  - 顶部状态条："当前进度 wave 2/4，5 pending，3 in progress"
  - 输入框："问我项目相关的问题"
  - 例子：
    - "下一个该做啥？" → 显示 top-3 待办 + 推荐顺序 + 阻塞原因
    - "DataLoader 有谁依赖？" → 列出所有 import + Mermaid 图
    - "完成这个能解锁什么？" → 列出 blocks 解锁的 todo
    - "为什么 build 挂了？" → 解析 cargo test 错误，定位 component

  实现：复用 bootstrap.sh --explain <comp> --json 拿数据，UI 层组装答案。不需要外部 LLM（如果想接，加个 openaiApiKey 配置项）。

  ---
  3. Real-Time Code Preview（实时代码预览）

  编辑 struct.json 时，旁边的 pane 实时显示生成的 Python/Rust/Go

  打开 struct.json，编辑器右侧自动出现 split pane：
  - 顶部下拉选目标语言
  - 上半屏显示对应 .py / .rs / .go / .ts 文件的生成内容
  - 高亮对应到 struct.json 哪个字段（点击 struct.json 的 component name，preview 里高亮 class 名）
  - 错错实时显示（如未填 required 字段，preview 显示 # ERROR: missing exports）

  实现：复用现有 generator 的 --plan 模式 + WebView。不写盘，纯预览。500ms debounce。

  ---
  4. Inline Implementation Badges（行内实现徽章）

  struct.json 编辑器里每个 component 旁显示状态

  编辑 struct.json 时：
  - DataLoader: { ... } → 旁边显示 ✓ implemented / ✗ not implemented
  - DataLoader.exports: [...] → 鼠标悬停显示生成的代码里这个 export 在哪一行
  - DataLoader.todos[0]: {...} → 旁边显示 ◯ pending / ◐ in_progress / ● done
  - DataLoader.todos[0].blocks: ["..."] → 旁显示 🔗 chains to: parser_1
  - 红色波浪线表示跟 schema 不符

  实现：用 vscode.DecorationProvider + languages.registerHoverProvider。每 1 秒轮询 .ai/dev_queue.json 跟 generated/<lang>/ 状态。

  ---
  5. Predictive Wave Timeline（预测性 Wave 时间线）

  底部状态栏扩展：可点击展开的 timeline

  底部状态栏上方加个 sticky bar：
  - [■■■□□] Wave 1 (3/5 done, 12 min) → [Wave 2] unlocked: parser_1, model_1
  - 鼠标悬停每个 wave 显示 todos 列表 + 预估剩余时间
  - 点击 wave 跳到对应 todos
  - "如果我完成 todo_X，wave Y 还需要 X 分钟解锁"

  实现：复用 compute_waves + .ai/dev_queue.json。预估时间 = 之前 todo 平均完成时间（持久化在 .ai/state.json 里）。

  ---
  6. Auto Test Generation Side Panel

  claim todo 后，右侧自动出现测试 stub

  点 claim 一个 todo：
  - 主编辑器光标自动跳到对应 generated 文件
  - 右侧 WebView 实时显示该 todo 的 acceptance_criteria
  - 下方"建议测试"自动生成：
  def test_data_loader_parses_csv():
      # Given a CSV file with 3 rows
      # When DataLoader.load() is called
      # Then raw_samples should have 3 entries
      # Acceptance: 实现文件路径批量加载（CSV/JSONL/Parquet）
  - 点 "插入到 tests/test_data_loader.py" → 写入文件

  实现：基于 bootstrap.sh --explain <comp> --json 的 example_test + acceptance_criteria 字段。模板里加几条 GPT 风格的 fill-in 模板。

  ---
  7. Dependency Graph 3D（3D 依赖图）

  不是 Mermaid 平面图，是 3D 力导向图

  点 "Open 3D Graph"：
  - 全屏 WebView，Three.js 渲染
  - 节点 = component，球体
  - 边 = import，曲线
  - 鼠标拖动旋转 / 滚轮缩放
  - pending todo 节点抖动 + 红色辉光
  - 在 done 节点上有 "✓" 纹理
  - 节点悬停显示 component 摘要
  - 跨 module 的依赖用 module 颜色区分

  实现：WebView + Three.js（CDN 加载 ~150 KB）。点击节点 → postMessage 回扩展 → 跳到 struct.json。

  ---
  8. "Wave Complete!" Celebration（完成庆祝）

  完成一个 wave 后，整个编辑器闪烁一下

  完成 wave 1 所有 todos：
  - 底部状态栏短暂显示 Wave 1 COMPLETE! +12 todos done in 23min
  - Activity Bar 图标变金色 1 秒
  - 渐变扫光（CSS animation）across the editor
  - 没声音（用户不爱），但有 1 秒钟的 progress bar celebration animation
  - 同时 sidebar 自动滚到 wave 2，显示 "unlocked: ..." 的列表

  实现：监听 dev_queue.json 变化，检测 wave 完成事件，触发 CSS animation。零依赖。

  ---
  实施优先级

  ┌────────┬──────────────────────────────┬──────────────────────┬────────┐
  │ 优先级 │             功能             │        复杂度        │ 印象分 │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 🥇 P0  │ #4 Inline Badges             │ 中（用现有数据）     │ ★★★★★  │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 🥇 P0  │ #1 Live Canvas               │ 高（WebView + d3）   │ ★★★★★  │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 🥈 P1  │ #3 Real-Time Preview         │ 中（复用 generator） │ ★★★★   │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 🥈 P1  │ #6 Auto Test Side Panel      │ 低                   │ ★★★★   │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 🥉 P2  │ #5 Predictive Timeline       │ 低                   │ ★★★    │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 🥉 P2  │ #8 Wave Complete Celebration │ 低                   │ ★★★    │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 💎 P3  │ #2 AI Companion Panel        │ 高（chat UI）        │ ★★★★   │
  ├────────┼──────────────────────────────┼──────────────────────┼────────┤
  │ 💎 P3  │ #7 3D Dependency Graph       │ 高（Three.js）       │ ★★★★★  │
  └────────┴──────────────────────────────┴──────────────────────┴────────┘

  ---
  我的推荐

  先做 #4 + #6：低中高难度组合，2 周可上线
  再做 #1 + #3：高难度但 wow，3 周可上线
  3D 和 AI Companion 留 Phase 4：等前 4 个验证用户反馈再做
