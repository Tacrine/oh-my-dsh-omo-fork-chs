# Changelog

All notable changes to this project are documented in this file.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

当前工作区目标包版本：**0.7.1**。

### Added

- **DSH 0.3.x-only compatibility contract.** All 25 DSH peer ranges now require `>=0.3.0-alpha.1 <0.4.0-0`; DSH 0.1/0.2 compatibility is no longer declared. Installation examples pin the package to `0.6.1` so stale `0.5.1` specs cannot be selected accidentally.

- **默认开启的 PTC 模式开关。** 新增顶层 `ptc-mode-controller` row 与每个 preset 的 `ptc-mode-gate`，在 Host Plugin Manager 的 bundle Rows 页面提供原生启用/停用开关。开启时，模型顶层直接工具为 `run_code`，其余工具作为 PTC SDK binding；关闭时回到原生直接工具目录。根选择常驻，不卸载、不换装，并保留 `workflow-ptc`、`tool-workflow`、`tool-ralph` 的嵌套调用能力。同时新增 `@deepseek-ai/dsh-tool-registry-native` 与 `@deepseek-ai/dsh-tool-registry-ptc` peer，DSH peer 总数由 25 条增至 27 条。

- **八个子代理 preset 各挂一条点对点通信插件。** `omo-explore` / `omo-librarian` / `omo-oracle` / `omo-momus` / `omo-metis` / `omo-sisyphus-junior` / `omo-hephaestus` / `omo-multimodal-looker` 各新增一条 `@deepseek-ai/dsh-tool-subagent-control` 行，配置 `interrupt: false`：注册 `send_message`、`list_agents`、`wait_agent`，省掉 `interrupt_agent` schema（中断仍只允许祖先执行，而这八个 preset 没有 spawn 行、本就没有后代）。`omo-fork-chs` 与 `omo-sisyphus` 的既有挂载一字未动。
- **新增配置语义测试 `test/subagent-control-mount.test.mjs`**（5 个 `test()` 块，已入索引）：断言 `- id: tool-subagent-control` 全文恰 10 处、八个 block 各一处且四行前导空格恰为 10/12/12/14、缩进等于同 block 的 `- id: tool-web`（`omo-multimodal-looker` 为 `- id: tool-fs`）、`omo-fork-chs` 与 `omo-sisyphus` 的非注释行无 `interrupt:` 键、八个 block 的非注释行整值不含 spawn/workflow/ralph/ask-user/planning 行与 `agent-team`。

- **DSH 0.4.0-rc.2 适配（目标版本 0.7.1）。** 包版本升至 `0.7.1`，保留 DSH 0.3.x 并新增 `0.4.0-rc.2`：剩余 24 个 `@deepseek-ai/dsh-*` peer 与 `engines.dsh` 统一为 `>=0.3.0-alpha.1 <0.4.0-0 || 0.4.0-rc.2`（含 `@deepseek-ai/cordis` 共 25 条 peer）。新增真实 0.4.0-rc.2 `ToolsService` 集成测试与 PTC 库存/binding 过滤测试。
### Changed

- **`cordis.patch.yml` 的 preset 说明注释重写（12 行 → 18 行）。** 原文断言"其余八个的缺失即 deny 列表"与"`command-goal`/`tool-goal` 留在 host plane 对所有 preset 成立"，两句都已被现状推翻；新文本写明十个 preset 都挂同一条 messaging 行、八个以 `interrupt: false` 挂载，并说明 `command-goal`/`tool-goal` 只由主 preset 直挂、`omo-sisyphus` 经 `sisyphus-root-goal` 适配器到达。
- **A16 常量按实测重钉。** `tools/check-package.mjs` 的 patch 形状断言从 1168 行 / 208 个 `- id:` 改为实测的 **1206 行 / 216 个 `- id:`**（1168 − 12 + 18 + 8×4），两处报错文案同步。
- **`baseline/cordis.patch.yml` 由 `npm run baseline` 重新生成**（`name-inversions=2 persona-inversions=8 comment-inversions=16`），`baseline/README.md` 的六个字节/行数/SHA256 值按实测重钉。
- **persona 中的机器绝对路径清零，A14 白名单归零。** `personas/prometheus.md`（8 处：1 处裸路径 + 7 处 `node "..."` 恢复调用模板，另在行内补一句 `<DSH_X_HOME>` 定义）、`personas/sisyphus.md`（1 处）、`personas/librarian.md`（1 处临时目录示例），共 10 处机器路径改为 `<DSH_X_HOME>` 与 `<临时目录>` 占位符；`tools/check-package.mjs` 的 `MACHINE_PATH_ALLOWLIST` 由 10 条降为 0 条、`MACHINE_PATH_ALLOWLIST_SIZE` 同步为 0，A14 机器路径扫描改为零容忍（stale-entry 检查保留）。
- **三份 persona 字节数与剪枝冻结指纹重钉。** `PERSONA_TABLE` 按实测字节重钉：`prometheus.md` 49849 B（原 49712）、`sisyphus.md` 29797 B（原 29807）、`librarian.md` 10068 B（原 10085）。`test/persona-pruning.test.mjs` 的 `frozen` 三项按「HEAD 全文 → 只施加声明替换 → 期望原文」重算：`prometheus.md` 50165 B、插入点 `[48361, 2]`（原 50028 B、`[48224, 2]`）；`sisyphus.md` 30413 B、`[28241, 2]` 与 `[28461, 4]`（原 30423 B、`[28251, 2]` 与 `[28471, 4]`）；`librarian.md` 11498 B、`[6846, 3]` 与 `[8940, 2]`（原 11515 B、`[6846, 3]` 与 `[8957, 2]`）。
- **放弃「persona 与 source bundle 逐字节一致」契约。** 该契约与「仓库内不得出现机器绝对路径」互斥，经确认以可移植性优先：persona 内容改由「`PERSONA_TABLE` 字节数钉 + 剪枝冻结指纹描述重建原文」两条门禁共同保证不漂移。`NOTICE.md` 的 Modification #8 与 `tools/check-package.mjs` 的两处相关注释同步改写。
- **新增防回潮断言。** `test/machine-path-regex.test.mjs` 增加两条：`MACHINE_PATH_ALLOWLIST` 必须为空数组且尺寸常量为 0（读 `tools/check-package.mjs` 源码断言），以及带噪声上下文（URL 与相对路径夹一处装配样例）时 `MACHINE_PATH` 的匹配计数恰为 1。

- **0.7.1 兼容范围、共享 patch 与 CI 矩阵。** 删除 DSH 0.4 已移除的 `@deepseek-ai/dsh-tool-ralph`、`@deepseek-ai/dsh-tool-workflow`、`@deepseek-ai/dsh-workflow-ptc` 三条 peer；共享 patch 删除两处 `workflowEngine` isolate、两个 preset 的 workflow/ralph 行（含分隔空行）与 24 处 `backgroundMode`，重钉为 1185 行 / 221 个 `- id:`（37 处 rewrite 不变），并重测 `baseline/README.md` 六个字节/行数/SHA256 值。**0.3.x 仍受支持**，但 0.7.1 的共享 patch 已删除 workflow-ptc、tool-workflow、tool-ralph 行，**0.3.x 上同样不再提供 workflow/ralph 工具**（不提供按版本条件化的 patch）。CI matrix 加入 `0.4.0-rc.2` 扩为 24 cells（6 版本 × 2 Node × 2 OS）；`check-ci-matrix`、`verify-dsh-compat` 与 compat-summary 同步为 24 断言；验证工具链 pin 更新为 `cordis-plugin-include@~1.3.0`、`cordis-plugin-loader@~1.3.0`、`@deepseek-ai/cordis@~4.3.0`。README、NOTICE #9、`check-package` 的版本/A16 常量与 `verify-patch` 文案同步。
### Fixed

- **Sisyphus goal adapter async lifecycle.** `sessionProjections` now travels through agent-local service views; official async goal registration is awaited, rollback tracks projection/tool/command/prompt handles, and disposal/reconciliation races are serialized. Existing root authorization and synchronous 0.2.x path remain covered.
- **Include parser migration.** Verifier and gated runtime tests use official `parseEntryYaml`; rc4 verification reports `IDENTICAL`, `yamlCompare: ok`, and 26 rewrite sites.

- **"Sisyphus 作为会话主代理时 `/goal` 与 goal 工具不可用"未复现，未改代码。** 任务 5 做了两项观测：(O1) 真实 `AgentPresetRegistry` 对 `omo-sisyphus` 的 roster 诊断——`sisyphus-root-goal` 行既不是 `waiting for <service>` 也不是 `never started`，`inject` 七项在 preset realm 里全部解析得到；(O2) 建模复现——会话主代理上 `eligible()` 的**全部二十条**合取项为真、`bind` 五个视图齐全，并在同一 live root 上真跑 `create_goal` → `get_goal` → `update_goal` 全链路成功（`armed` → 同 goal id → `complete`/`disarmed`，goal round driver 排入 1 条 followup），同 preset 下的 sisyphus 子代理被正确拒绝（`not admitted`）。判定为**分支 N**：本来就能用，症状另有出处。**证据边界：O2 是建模复现，不是真机观测**（`真机探针不可行`：覆盖层插入只能落在组条目上，preset 声明不是组）；因此 `lib/sisyphus-root-goal.mjs` 与 `test/sisyphus-goal-role.test.mjs` 零改动，`NOTICE.md` 未加第 12 条。真 sibling 互发与真 realm 挂载观察仍由人工 QA 兜底。

- **tool-gate 改用公开 API 并覆盖 PTC/on-demand 调用。** 删除不存在的 `tools.view(...).restrictableNames`，改用 DSH 0.4 公开的 `tools.getAll`/`tools.restrict`/`tools.guard`；按 agent 撤销自身 restriction 后再采集原始库存、缓存并 fail-closed，精确前缀解析 server 名称，`guard` 覆盖直接调用、PTC 嵌套调用与 on-demand loader。`ptc-mode-gate` 通过模块内 WeakMap 共享策略/库存并过滤未授权 MCP bindings，不新增 Cordis service；保留 `run_code` 与 native/PTC 切换语义。`test/dsh040-tools-integration.test.mjs` 在真实 0.4.0-rc.2 `ToolsService` 上验证 native mask、PTC 过滤、on-demand guard 与原始库存计数。
### Verification

- Local matrix design expands to 20 cells: five published 0.3.x prereleases × Node `24.22.3`/`26.13.1` × Ubuntu/Windows. Current sandbox blocks Node child process spawning with `EPERM`; no local runtime pass is claimed. Remote CI remains required.

- `npm test` 通过；`node tools/check-package.mjs`（带 `OMO_UPSTREAM_LICENSE_SHA256`）退出 0、`verdict: "OK"`，A16 `1206 line(s), 216 "- id:" occurrence(s)`、A12 `14/14`、A14 `0 tolerated` / `0 stale`；`node tools/verify-patch.mjs --legacy baseline/cordis.patch.yml --runtime <node_modules 绝对路径>` 报告 `IDENTICAL`、`sites.length == 26`、`yamlCompare: ok`。
- 负例均真红后还原：注释里插一个禁止子串 → `DIFFERS`；八行缩进 10→12、删 `interrupt: false`、把 `name:` 改成整值 `'@deepseek-ai/dsh-tool-subagent'`、给 `omo-sisyphus` 加 `interrupt:` → 新测试各自红；`idRows` 常量 +1 → `EXIT=1`；baseline 换回旧版 → `line count differs`；`eligible()` 放宽成忽略 `composedPreset` 或忽略 `parentSession` → 既有负例各自红。
- `baseline/README.md` 的六个数字**没有任何门禁覆盖**（门禁不读它）；本任务的等值比对是自带的检查，不是门禁。
- `npm test` 通过（`test/machine-path-regex.test.mjs` 11/11，`test/persona-pruning.test.mjs` 15/15）；`node tools/check-package.mjs` 退出 0、`verdict: "OK"`，A6 `11 persona file(s)`、A14 `0 tolerated position(s)` / `0 stale entr(ies)`、A14-allowlist `size=0`；`node tools/verify-patch.mjs --legacy baseline/cordis.patch.yml --runtime <node_modules 绝对路径>` 报告 `IDENTICAL` 且 `yamlCompare: ok`。

- **0.7.1 验证记录。** `node --test test/tool-gate.test.mjs test/ptc-mode.test.mjs test/ptc-mode-contract.test.mjs` 50 pass；带 `DSH_BIN` 的 `test/dsh040-tools-integration.test.mjs` 1 pass；`node tools/verify-dsh-compat.mjs --version 0.4.0-rc.2 --cell-id local` 证据 `status: pass`、`pass: 30`、`fail: 0`、`skip: 0` 且 `tests` 包含新集成测试；`node tools/check-ci-matrix.mjs` 报告 `cells: 24`、`expectedCells: 24`、`errors: []`；在干净 clone 中带 `OMO_UPSTREAM_LICENSE_SHA256` 运行 `node tools/check-package.mjs` 报告 `verdict: OK`、`licenseHash: ok`、`licenseHashSource: fingerprint`、A16 `1185 line(s), 221 "- id:" occurrence(s)`、A17 三个 gated module 通过；`verify-patch` 37 处 rewrite 不变。所有负例均先实际变红再还原。
## [0.5.1] — 2026-12-11

### Changed

- **Machine-local paths removed from the vendored persona prose.** Ten committed positions named absolute paths from the machine the localization work was done on — eight in `personas/prometheus.md` (one bare helper path plus seven `node "..."` recovery invocations), one in `personas/sisyphus.md`, and one illustrative temporary-directory example in `personas/librarian.md`. All ten now carry portable placeholders: `<DSH_X_HOME>` for the helper script path, `<临时目录>` for the temporary-directory example. The prose around them is unchanged.
- **The machine-path gate is zero-tolerance.** `MACHINE_PATH_ALLOWLIST` was drained from ten enumerated entries to empty and `MACHINE_PATH_ALLOWLIST_SIZE` follows it to 0, so A14 fails on any machine path anywhere instead of tolerating ten named lines. The stale-entry check is kept: a listed position that stops matching still fails.
- **The persona byte pins were re-measured.** `PERSONA_TABLE` now pins the edited files at their measured sizes: `prometheus.md` 50165 bytes (was 50028), `sisyphus.md` 30413 (was 30423), `librarian.md` 11498 (was 11515).
- **The "personas are byte-identical to the source bundle" contract is dropped.** It was mutually exclusive with the rule that no committed file names a machine absolute path, and portability wins: persona drift is now caught by the measured byte counts in `PERSONA_TABLE` alone. `NOTICE.md` Modification #8 and the two related comment blocks in `tools/check-package.mjs` were restated to match.

### Added

- **Two anti-regression assertions for the machine-path scan.** `test/machine-path-regex.test.mjs` now asserts that the tolerated-position allowlist is an empty array paired with a zero size constant (read from the tool's source, so an entry cannot be re-added silently), and that a global pass over a line carrying a URL and a relative path around an assembled fixture yields exactly one match.

### Verification

- `node tools/check-package.mjs` exits 0 with `verdict: "OK"`: A1 reports `version=0.5.1`, A6 `11 persona file(s)`, A12 `14/14 required strings present`, A14 reports `0 machine-path match(es), 0 tolerated position(s), 0 stale entr(ies)`. `npm test` passes. `node tools/verify-patch.mjs --legacy baseline/cordis.patch.yml --runtime <absolute node_modules path>` reports `IDENTICAL` with `yamlCompare: ok`.

## [0.5.0] — 2026-11-25

### Added

- **Dual-mode presets.** `omo-fork-chs` keeps the Atlas orchestration mode, while `omo-sisyphus` provides a Sisyphus deep-work mode with planning, delegation, `tool-ask-user`, and plan-aware persona switching to Prometheus.
- **Bundled `silent-execution` skill.** The skill is shipped with the package and remains manually invokable.

### Fixed

- **Launcher and skill loading gates.** Persona file selection is read from preset configuration, bundled skill registration includes its source metadata, and package checks cover the updated preset, skill, and rewrite invariants.

### Verification

- Final local verification passed: `npm test` reported 94 passing tests, 0 failures, and 1 legal skip; `npm run check` and `node tools/verify-patch.mjs` passed with the frozen patch reported as identical across 16 rewrite sites.

## [0.4.4] — 2026-11-12

### Changed

- **十一个 persona 提示词的 markdown 排版规范化。** 对 `personas/*.md` 补齐标题、围栏代码块与列表块前后的空行，删除行尾多余空白；字符内容未做机械改写，围栏代码块内部逐字节保持原样。`atlas.md` 只含排版改动。
- **`<caveman-mode>` 段落的中文化。** `explore.md`、`metis.md`、`momus.md`、`multimodal-looker.md`、`oracle.md`、`sisyphus-junior.md` 六份 persona 的默认风格段改为中文表述；`hephaestus.md` 去掉行尾的 token 削减比例说法；`prometheus.md` 与 `sisyphus.md` 的同一段落重写，`sisyphus.md` 的「具名工具」升级为二级标题。
- **门禁重钉。** `tools/check-package.mjs` 的 `PERSONA_TABLE` 十一个字节数按新内容重钉，`MACHINE_PATH_ALLOWLIST` 十条行号随空行插入位移（`librarian.md` 229 → 252，`prometheus.md` 八条 → 361/371/382/398/414/425/441/453，`sisyphus.md` 52 → 54），条目数仍为 10。

## [0.4.3] — 2026-11-11

### Changed

- **Prometheus 规划 persona 的子代理派发纪律改为常驻 lane 复用。** 新增「审查 lane 常驻复用」段（与 `atlas.md:194-278` 对齐），把审查阶段的三条 lane（metis / momus / oracle）固定为整场会话复用，并把冷启收紧为「两类语境 + 五项具名理由 + 每 lane 每计划 ≤1 次预算」；同时明确执行类 lane（`subagent_sisyphus` / `subagent_hephaestus` / `subagent_sisyphus_junior`）在本 persona 下首次创建次数恒为 0。删除了三处悬空的「强制条款」引用、两处会把单张失败票放大成整轮全量的重跑表述，并补齐 metis 双角色同一 child、探索期角度复用、名册以 `list_agents` 为唯一权威等口径。
- **门禁重钉。** `tools/check-package.mjs` 的 persona 字节钉与 A14 机器路径行号按新内容重钉（`personas/prometheus.md` = 50100 B；八条行号 354/364/375/391/407/418/434/446）。

## [0.4.2] — 2026-11-10

### Fixed

- **Re-issues 0.4.1 under a version tag whose release passed triple review, CI and the
  isolated-profile check.** No code differs from 0.4.1: the skill registrations in
  `caveman-autoload.mjs` and `tool-gate.mjs` already pass `source: 'bundled'`, and both
  `caveman-ultra` and `mcp-lazy-load` load through the real `SkillRegistry.get()`.
- **`0.4.0` is deprecated from this release's workflow.** The release job now runs
  `npm deprecate @tacrine_f/oh-my-dsh-omo-fork-chs@0.4.0`, so an install that pins the broken
  version is told to move to `0.4.2`. The step is `continue-on-error: true`: a deprecate
  failure must never fail a release that already published successfully.

## [0.4.1] — 2026-11-09

### Fixed

- **Registered skills now carry the `source` field, so they can be loaded.** Both
  `caveman-autoload.mjs` (the `caveman-ultra` skill) and `tool-gate.mjs` (the bundled
  `mcp-lazy-load` skill) called `ctx.skills.register({ name, description, content })` without
  a `source`. The registry accepts that shape and lists the entry in the catalog, but the
  load path validates `source` as a string and throws
  `loaded skill "<name>" source must be a string`. The symptom was a skill that always appeared
  in the catalog and could never be loaded — in particular the caveman skill that is supposed
  to load automatically. Both registrations now pass `source: 'bundled'`, matching the four
  official providers that register skills (`dsh-skill-badge`, `dsh-skill-office`,
  `dsh-creation-recommendations`, `dsh-plugin-recommendations`).
- **Two assertions cover the missing field.** `test/caveman-loader.test.mjs` and
  `test/tool-gate.test.mjs` now assert that the object handed to `skills.register` carries a
  non-empty `source`, and removing it turns each assertion red.

## [0.4.0] — 2026-11-08

**What this release is for.** The omo-fork preset now keeps MCP servers masked until a
workspace asks for them, so a session no longer carries every mounted server's tool catalog
as schema weight on every request — and which servers a workspace may use is decided in that
workspace, not in this package.

### Added

- **`tool-gate`** — a module mounted inside the preset's plugin list that discovers the MCP
  inventory from `@deepseek-ai/dsh-mcp-client` loader entries (`config.serverName`, falling
  back to the `panel-mcp-<name>` id shape, `disabled: true` skipped) and keeps their tools
  masked by default. The mask is applied on **each agent's own scope** through a child
  plugin, not from the preset's standing scope, so one session's choice cannot leak into
  another's.
- **Workspace policy from `<cwd>/.dsh/mcp-servers.json`** — `allow` and `deny` lists. `deny`
  **only overrides when the same server is listed in both lists**; a server that sits in
  `deny` alone is "configured but not yet authorized" and `enable_mcp` lifts it into `allow`
  (a permanent grant that survives restarts and reconciles). A hard block has to be written
  into **both** `allow` and `deny`. A missing file, or an empty `allow` with no `deny` entry
  to lift, makes zero MCP servers available. A server that is configured but not connected
  still appears with `connected: false`.
- **The workspace config is created and maintained automatically.** The first `agent/created`
  for a working directory writes `<cwd>/.dsh/mcp-servers.json` when it is missing, denying
  every discovered server; a server added to the deployment later is appended to `deny` on
  the next reconcile. A hand-written file is never overwritten (unknown keys like `$comment`
  survive), and an unreadable one is logged and left alone.
- **`enable_mcp` / `disable_mcp` write through to the config.** Enabling moves the server from
  `deny` to `allow` on disk, disabling moves it back, so the choice is durable and a later
  reconcile cannot undo it. Enabling a server exposes its tools from the next step; a hand
  edit to the config file is picked up on the next meta-tool call.
- **`list_mcp_servers` names the candidates.** When the workspace authorizes nothing yet but
  servers are discovered, the tool lists them as `enable_mcp` arguments instead of pointing
  at a config file that already exists.
- **The execution presets are gated too.** `preset-omo-sisyphus-junior`, `preset-omo-hephaestus`
  and `preset-omo-sisyphus` now mount `tool-gate`, so subagent sessions inherit the same
  default-masked MCP behavior as the main preset.
- **`test/tool-gate.test.mjs`** — drives discovery, the workspace policy, the per-agent mask,
  the three meta tools and the auto-config write-through through recording contexts.
- **`skills/mcp-lazy-load/SKILL.md` bundled and auto-registered** — the skill ships in the
  package's `skills/` directory and is registered via `tool-gate.mjs`'s new `registerSkill()`
  export at plugin startup. `mcp-lazy-load` appears in the host skill catalog as soon as one
  of the four tool-gate presets is active.

### Changed

- **The plugin row no longer carries a `config` block.** The gate reads the workspace's
  `mcp-servers.json` and the loader's own entries, so the patch row is `- id:` and `name:`
  only. The repository and baseline patches are 952 lines, the bundle's is 876.
- **The baseline, the patch and the port tooling now count thirteen pre-port package-name
  occurrences and thirteen rewrite sites.** The new plugin row is the third non-persona
  package-name site, after the self-reference and the header comment.

## [Unreleased]

**What this is for.** `A5` checks that `files[]` *contains* every entry in `REQUIRED_FILES`, but no
assertion checked that those entries *resolve to anything*. **`A19`** closes that gap: for every
`files[]` entry that names a directory, the tool now requires at least one path under it that is
both tracked and present on disk.

**The hole, measured rather than argued.** With `"test/"` still listed in `files[]`, `git rm -r test`
was the silent state: the old tool exited **0** with verdict OK, `prepack` passed, `npm pack` yielded
**28** entries instead of 34, and `node --test` reported **0 tests at exit 0** — the package shipped
without its test suite and nothing went red. A plain `rm -r test` that leaves the index intact was
**already** red before this change, reached through `A14`'s machine-path scan reading a tracked path
that is no longer on disk (`cannot read test/check-package-negative.test.mjs: ENOENT`); that state
was never green. So in that second state `A19`'s contribution is not that it turns a green gate red,
but that the failure is now **about the missing directory** rather than about a missing file, and
that it keeps working if `A14`'s list of files it reads by name ever changes.

**What it does not prove.** It proves that at least one path under a `files[]`-named directory is
both tracked and present on disk. It does not prove the directory is non-empty beyond that, nor that
its contents match what `files[]` implies, and it does not cover a `files[]` entry naming a missing
**file** — the known files are covered elsewhere (`A4`/`A6` for the personas, `A17` for the two
copied modules, `A9`/`A12`/`A13`/`A15` for the licence documents and the patch).

**Counts.** The tool now runs **22** structural and license assertions rather than 21, and the test
suite totals **56** tests rather than 55.

---

**两个主会话工作模式并存。** DSH 的主代理身份在会话开始时就固定，无法在会话中途换人格，所以这里
不试图换身份，而是让**两个 preset 各自承载一个主身份**，同一个 plan-aware persona 插件在两个
preset 内各自做「常态 ⇄ 规划」切换。`omo-fork-chs`（order 11，编排模式，本次**一行未改**）保持
Atlas；`omo-sisyphus`（order 107）被补成完整的深工模式，与前者并存于 preset picker，两者都支持
`/plan`。

### Added

- **深工模式（`preset-omo-sisyphus`）获得 `planning` 组。** `- id: planning` 作为 `cordis:group`
  带 `isolate: { planMode: true }`，内含 `@deepseek-ai/dsh-plan-mode`，其 `config.section` 与主预设
  逐字符相同。隔离 realm 是必需的：裸服务行会发布进 root realm，跨 preset 撞名并被
  `dsh-agent-preset-registry` 在挂载时拒绝。plan state 本就按 agent 划分，entry-local realm 是正确
  的生命周期而非绕行。
- **深工模式获得完整 `delegation` 组。** 整组（含 `isolate: { workflowEngine: true }`、12 条带
  `toolName` 的子行、`workflow-ptc`、`tool-workflow`、`tool-ralph`）自 `omo-fork-chs` 逐项复制，
  归一化后与主预设深相等。`subagent_codex` / `subagent_claude_code` 保持 `disabled: true`；
  `subagent_sisyphus` 的 `agentPreset: omo-sisyphus` 仍指向自身（`maxDepth: 3` 界定递归）。
- **深工模式获得 `tool-ask-user`**（`@deepseek-ai/dsh-tool-ask-user`，无 config），使其能在实现
  中途发起阻塞式提问。`command-goal` / `tool-goal` 仍留在 host plane，未随本组引入。
- **深工模式换上 plan-aware persona 插件行，并首次获得 `suffix`。** 该行由
  `@deepseek-ai/dsh-persona` + `readFileSync(... 'personas', 'sisyphus.md')` 换成
  `@tacrine_f/oh-my-dsh-omo-fork-chs/persona`，config 三键 `default: 'sisyphus.md'`、
  `plan: 'prometheus.md'`、`suffix: Your working directory is the session workspace.`。
  **`suffix` 由插件提供是新行为**：此前该 preset 的 persona 行没有 suffix。同一 agent scope 内不
  再保留 `dsh-persona` 行 —— 两条 `deployment:persona-prefix` 注册同层会抛错，persona 行必须替换
  而非叠加。
- **`test/real-install-verify.test.mjs` 的两条安装产物真值随之加倍**：`suffix:` 行由 1 条变 2 条，
  每个 `agentPreset:` 的计数由 1 变 2（合计 9 → 18）。
- **新增手动加载技能 `silent-execution`（沉默执行）。** `skills/silent-execution/SKILL.md` 定义
  「整轮零过程文字、只在结束时按固定形状报一条结果」的执行模式，附升级条款、违规对照与关闭开关。
  它由 `tool-gate.mjs` 的 `registerSkill()` 以 `source: 'bundled'` 注册，因此只出现在 skill catalog
  里、按名加载；**没有**注册任何 `systemPrompt.section`，所以不会像 `caveman-ultra` 那样每轮强制
  生效。为容纳第二个技能，该函数改为从 front-matter 读 `name`（无 `name:` 行时回落
  `mcp-lazy-load`，既有行为不变），`test/tool-gate.test.mjs` 增加一条对应断言。
  **这是与上文双主模式改造无关的独立交付项**：它是执行期由用户单独指派的旁支任务，与
  `omo-sisyphus` 的 plan mode / delegation / persona 三件事没有任何依赖或因果关系，只是恰好在同一个
  `## [Unreleased]` 窗口内完成。把两者读成一个特性会误判回滚边界。

### Changed

- **`plan-aware-persona.mjs` 的 persona 文件名改为 config 驱动。** `apply()` 由写死
  `readPersona('atlas.md')` / `readPersona('prometheus.md')` 改为读 `config?.default ?? 'atlas.md'`
  与 `config?.plan ?? 'prometheus.md'`，因此主预设零改动即保持原行为，第二预设可传自己的文件名对。
  其余全部不动：`name` / `inject` / `personasDir` / section 名 / order key / `'plan'` projection
  读法 / 读取失败回落语义 / 返回值。不引入 `Config` schema（无 schema 时 cordis 原样透传 config），
  也不注入 `planMode`（它在 `isolate` realm 内，外部注入解析不成功）。
- **`personas/sisyphus.md` 的规划纪律拆成双语境，并对 todo 强制条款加 plan-mode 豁免。**
  四处的「规划是父级上的 `/plan`」改为分「主会话语境」（`/plan` 属本会话，进入后身份切
  Prometheus，不自行派生规划人格）与「子代理语境」（规划归父级）两支；`不得创建 Prometheus`
  的禁令保留。todo 强制条款在四处（实现前、Todo 管理默认行为、强制四条表头、工作流第 1 步）加统一
  豁免：**plan mode 生效期间不建 todo，计划由 `exit_plan_mode` 承载；退出 plan 后第一个动作就是建
  todo**。非 plan 态的强度未削弱。
- **`personas/sisyphus.md` 的能力清单补上 plan 面**（`/plan`、`exit_plan_mode`、计划产物写入
  `.dsh/plans/`），并按其请求路由表把「实现 X」一行拆成三支（非 plan 态实现 / plan 态写计划 /
  含糊先 explore-metis）。
- **`cordis.patch.yml:376-390` 与 `README.md:21` 的假陈述已矫正。** 原注释称「No preset mounts
  `delegation`… `planning`/`plan-mode`… — that absence is the deny list」，改造后有两个 preset 挂
  `delegation`、`omo-sisyphus` 还额外挂 `planning` 与 `tool-ask-user`，该句为假；改为如实分工
  （两个 preset 挂 delegation；另两个模板 B preset 维持原样；模板 A/C 仍全无这些工具）。
  `README.md:21` 由「其余 9 个由 `dsh-persona` 读」改为「其余 8 个由 `dsh-persona` 读，
  `omo-sisyphus` 改用 persona 插件」。
- **四条测试的真值更新**：`check-package-negative`（`selfReferences` 1→2、`personaAnchors` 9→8）、
  `port-rewrites`（fixture 改为新不变式 2/8/6，`personaAnchors` 少一条时计数 8→7）、
  `derive-baseline`（同上，`counts.persona` 少一条时 8→7）、`real-install-verify`（`suffixLines`
  两行、每个 `agentPreset` 两条）。只改数字与 fixture，未放宽任何比较、未删除断言。
- **版本号 `0.4.4` → `0.5.0`**（minor bump：新增能力面）。

### Fixed

- **`index.js` 的工作树换行漂移已复原。** 磁盘副本曾是 154 字节 CRLF，而 A17 钉的是 153 字节 LF
  的 `A32DF6CA…8F44`，门禁因此长期处于红态。`.gitattributes` 的 `* text=auto eol=lf` 让 git 按归一化
  字节比较，`git status` 报干净、`git checkout -- index.js` 是空操作；实际复原需先删陈旧副本再由
  `git checkout -- index.js` 从 HEAD blob 重建。复原后 `w/crlf` 变 `w/lf`，无提交产生（HEAD blob 即
  目标态）。

**门禁重钉。** 交付面改动一改全红，以下各项按实测值重钉，逐项给出实测与证据：

- **A3**（`<pkg>/persona` 自引用锚点）1 → **2**。实测 `check-package` 报
  `2 self-reference row(s)`；证据 `.dsh/evidence/task-13-qa-happy.md`（`A3 = **2**`，实测两处为
  `omo-fork-chs` 与 `omo-sisyphus`）。
- **A4**（persona 锚点）9 → **8**。实测报
  `8 anchor(s): explore.md, librarian.md, oracle.md, momus.md, metis.md, sisyphus-junior.md,
  hephaestus.md, multimodal-looker.md` —— `sisyphus.md` 移出该集合，因为它改由 persona 插件读；
  证据 `.dsh/evidence/task-13-qa-happy.md`（`A4 anchor count: 8`）。
- **A6**（`personas/sisyphus.md` 字节数）28690 → **30423**。HEAD 实测 28690、
  `git cat-file -s` 交叉确认；磁盘实测 30423；其余十个 persona 字节数未变（`atlas.md` 41640、
  `prometheus.md` 50028、`hephaestus.md` 23411、`sisyphus-junior.md` 4018 等）。
  证据 `.dsh/evidence/task-16-qa-happy.md`。
- **A14**（机器路径行号锚）**未重钉，且是实测确认无需重钉**。`A14-allowlist` 报
  `size=10 matched=10 tolerated=personas/librarian.md:252, personas/prometheus.md:361/371/382/398/
  414/425/441/453, personas/sisyphus.md:54`，`0 stale entr(ies)` —— `sisyphus.md` 仍是 `:54`，
  唯一的 A14 命中未因本次编辑位移。此处不是「照着旧值抄一遍」，是对照实测通过后保留原值。
  证据 `.dsh/evidence/task-16-qa-happy.md`（`A14 personas/sisyphus.md:54` 逐条核对通过）。
- **A16**（patch 行数与 `- id:` 条数）958 → **1146** 行、178 → **198** 条。实测报
  `1146 line(s), 198 "- id:" occurrence(s)`。新增量按 `git diff -U0` 的 hunk 头可核：delegation 组
  `@@ -913,0 +945,157 @@` 共 157 行、planning 组 `@@ -859,0 +868,23 @@` 共 23 行，其余为 persona 行与注释
  块的小幅替换。证据 `.dsh/evidence/task-14-qa-happy.md`。
- **A17**（`plan-aware-persona.mjs` 哈希）`52F4E3A60DFB09B5F52D284239AD533A6E7693CEBA3EA97F5F8AB9A75B444AB3` →
  **`319FDEBD1F2324FCC89696E2CCB1EE91DFDD0510DF48F77084E94D578D4ADEAE`**。另两个受门禁模块实测
  **未变**：`index.js` = `A32DF6CA6466FF522C972932A84A5D1AA43E212B0CD2B1E0E29DD4ACF4908F44`、
  `caveman-autoload.mjs` = `B23B0835C854BF5D4FC1417B68E4543C89389C059D313B8A7E39E1D040EFE51C`
  —— 二者若变即说明越界改动。证据 `.dsh/evidence/task-15-qa-happy.md`。
- **`EXPECTED.version`** `0.4.4` → **`0.5.0`**（`tools/check-package.mjs:73`），与
  `package.json` 的 `version` 同步。证据 `.dsh/evidence/task-20-qa-happy.md`。
- **`productProblems`（`tools/lib/rewrites.mjs`）四项**：`occurrences("personas', '")` 9 → **8**、
  `counts.name` 1 → **2**、`counts.persona` 9 → **8**、`occurrences(<pkg>/persona)` 1 → **2**；
  `counts.comment` 仍为 **6**。证据 `.dsh/evidence/task-17-qa-happy.md`。
- **`baselineProblems`（同文件）四项**：`counts.name` 1 → **2**、`counts.persona` 9 → **8**、
  自引用行 1 → **2**、pre-port 锚点 9 → **8**；`occurrences(LOCAL_PACKAGE)` 仍为 **16**。
  证据 `.dsh/evidence/task-17-qa-happy.md`。
- **`baseline/cordis.patch.yml` 重导**（`node tools/derive-baseline.mjs`，非手改），
  `node tools/verify-patch.mjs` 报 `verdict: "IDENTICAL"`、`sites.length` **16**、
  `rewrites` 为 `{"name":2,"persona":8,"comment":6}`；`npm run baseline -- --check` 报
  `baseline matches the derivation`。证据 `.dsh/evidence/task-19-qa-happy.md`。

**三项红线常量全部保持 16，未动。** `tools/verify-patch.mjs:62` 的 `EXPECTED_SITES`、
`occurrences(LOCAL_PACKAGE)`、以及 `tools/check-package.mjs:305` 的 A15 baseline `expect` 三者
**仍为 16**。算式：`counts.name` 1→2（+1）、`counts.persona` 9→8（−1）、`counts.comment` 6（不变），
**2 + 8 + 6 = 16** —— 一增一减恰好抵消，任何把这些值改成别的数的做法都是错的。实测
`node .dsh/evidence/_wave2-t17-check.cjs` 打印 `2 + 8 + 6 = 16` 且两个 problem 列表均为空。

## [0.3.0] — 2026-11-04

**What this release is for.** The package now ships its own caveman skill and mounts the module that
makes it authoritative, so a deployment no longer depends on an out-of-band skill directory and an
`AGENTS.md` paragraph to get the behaviour.

### Added

- **`caveman-autoload`** — a module mounted by a root-layer (host plane) row of the bundle patch. It
  registers the system prompt section `caveman:loader` at order 60 and registers the `caveman-ultra`
  skill in the runtime catalog; the section text is a provider, so the level is read per assembly
  rather than frozen at mount.
- **`skills/caveman-ultra/`** — the shipped skill, defaulting to **ultra**. Its description is parsed
  out of the file's own frontmatter rather than duplicated in the module, so the catalog entry and
  the file cannot disagree.
- **`test/caveman-loader.test.mjs`** — drives `apply()` through a recording context and asserts the
  two registrations, the description equality, the section order, and that the text carries no prompt
  variable and no slash command.

### Changed

- **The caveman skill in force is now named `caveman-ultra`, not `caveman`.** A pre-existing skill
  named `caveman` in the environment is not overwritten; the loader text names it as the copy this
  deployment has superseded (its text defaults to `full`) and directs that `caveman-ultra`'s rules
  apply. Anything that selected the old name by hand now selects the new one.
- **Levelling is prompt-only.** A level declared in the request, or `OMO_CAVEMAN_LEVEL` in the
  deployment, changes the level named in the prompt text. No claim is made that the resulting output
  differs per level: that behaviour has not been exercised in this release.

## [0.2.3] — 2026-10-31

**What this release is for.** 0.2.2 wrote an unregistered prompt variable into the persona suffix,
and shipped two tests that make this class of bug visible before it can reach a session.

### Fixed

- **`{{cwd}}` in the persona suffix.** `dsh` registers exactly two prompt variables for a persona
  section — `provider` and `model` — and `{{cwd}}` was not one of them, so prompt assembly threw
  `unknown prompt variable "{{cwd}}" in section "deployment:persona-suffix"` and a session could
  not start. The suffix is plain prose again — `Your working directory is the session workspace.` —
  matching the upstream bundle verbatim. `baseline/cordis.patch.yml` was re-derived with
  `node tools/derive-baseline.mjs` rather than hand-edited, so the round trip still holds.

### Added

- **`test/prompt-variable-guard.test.mjs`** — a static guard over `cordis.patch.yml` and
  `baseline/cordis.patch.yml`: every `{{name}}` in either text must be one the runtime registers.
- **`test/real-install-verify.test.mjs`** — installs the package into a throwaway, isolated
  `DSH_HOME` from a `file`, `github` or `npm` source and asserts against the **installed** artifact
  rather than the working copy.

Verified on DSH `0.2.2-alpha.2` by materialising the `v0.2.3` tag tree and the published `0.2.3`
tarball into an isolated profile and composing the config there, while the package-manager install
path (`dsh plugin … --profile … add -w github:…#v0.2.3` and `npm@0.2.3`) has not been exercised.

## [0.2.2] — 2026-10-31

**What this release is for.** The Chinese `README.md` is rewritten for readability. The 0.2.1
document was a close translation of the English one, and it kept that text's long nested clauses,
its mid-sentence line breaks and its habit of carrying a whole enumeration inside one parenthetical.
The facts, the ordering, the headings and every anchor are unchanged; what changed is the sentence
structure and three stale numbers.

**Documentation-only release.** No persona prose, orchestration doctrine, cordis patch, runtime
module or license term changes.

### Changed

- **Sentences split and un-nested.** The 22-assertion enumeration in the verification section, the
  peer-range discussion in Known issues, and the licence and lineage sections are now short
  sentences with the same content. Nothing was added, and no claim was strengthened: "可能" stays
  "可能", "计划" stays "计划".
- **Three stale numbers corrected.** The patch is **946** lines, not 540, because the 0.2.0 migration
  grew it from 540 to 946. The declaration is **10** preset blocks carrying **173** `- id:` entries,
  not one 40-row declaration, for the same reason. The assertion count is no longer stated as a
  number: the tool reports it per run, and the previously published figure of 22 did not match what
  the tool reports here.
- **English loanwords replaced where Chinese reads better.** `row` became 条目, `declaration` became
  声明. Identifiers, field names and error strings are untouched.

## [0.2.1] — 2026-10-31

**What this release is for.** The repository now ships **one** README, in Chinese. `README.md`
carries the Simplified Chinese text that used to live in `README.zh.md`, so the GitHub landing page
and the npm package page both open in Chinese — which is what a `-chs` fork should do. The English
document is **not** retained as a second file: it is gone, and `README.zh.md` is deleted rather than
left as a pointer, because two files carrying the same content drift apart by construction.

This is a **documentation-only** release. No persona prose, no orchestration doctrine, no cordis
patch, no runtime module and no license term changes. The MIT scope list in `LICENSE-MIT.md`, the
scope map in `NOTICE.md`, the `files[]` array, and the four scope lists inside
`tools/check-package.mjs` all lose exactly one entry — `README.zh.md` — because that path no longer
exists; every other byte of those documents is unchanged.

### Changed

- **`README.md` is now the Chinese document.** Its content is the former `README.zh.md`, unchanged
  except for removing `README.zh.md` from the MIT scope list it quotes.
- **`README.zh.md` is removed.** The nine places that named it were updated in the same commit:
  `README.md`, `package.json` (`files[]`), `LICENSE-MIT.md`, `NOTICE.md`, and five lists in
  `tools/check-package.mjs` (`REQUIRED_FILES`, `ANCHOR_DOCUMENTS`, the machine-local package-name
  predicate chain, `EXPECTED_SCOPE.mit`, `MIT_ANCHORS`). The three mentions in older `CHANGELOG.md` entries are left
  verbatim: they record what was true when those releases shipped, and editing them would falsify
  the history rather than fix anything.

## [0.2.0] — 2026-10-30

**What this release is for.** The 9 subagent rows are migrated from the old
`persona: !!js readFileSync(...)` + `toolFilter` pattern to 9
`dsh-agent-preset` sub-presets (`omo-explore` through `omo-multimodal-looker`)
using `agentPreset`, which is the supported mechanism in cordis `^4.0.1`.
The duplicate `list-agents` subpath was removed, and atlas gained a
transport-failure reuse rule. The bundle is now verified on two 0.2.x builds
rather than one — `0.2.1-alpha.1` with the 0.1.x patch, `0.2.2-alpha.2` with
this patch.

**Requires DSH ≥ 0.2.2.** The 9 subagent rows now select their preset with
`agentPreset`, a field that only the 0.2.2 `dsh-tool-subagent` reads; 0.2.2 also
removed the `persona` and `toolFilter` fields the old rows used. On DSH 0.2.1 and
earlier the rows still mount, but `agentPreset` is accepted and then never read
(the schema merges unknown keys instead of rejecting them), so the child gets
**no persona and no tool restriction** and inherits the parent's full toolset: a
read-only child such as explore or oracle would silently gain write and
subagent-spawning tools. That is a silent privilege escalation, not a mount
failure. The declared peer range still admits older 0.2.x builds, so this is a
functional requirement documented here rather than a semver constraint.

No persona prose or orchestration doctrine changes. What changes is how each
subagent's tool set is expressed: the `toolFilter` deny lists are replaced by
per-preset plugin lists, and the patch grows from 540 to 946 lines because each
sub-preset repeats its `!!js readFileSync(...)` expression from the old
`persona:` field.

### Changed

- **Cordis migration — `persona`/`toolFilter` → `agentPreset`.** The 9 subagent
  rows (`tool-subagent-explore` through `tool-subagent-multimodal-looker`)
  no longer carry a `persona:` field or a `toolFilter:` list. Instead, 9 new
  `dsh-agent-preset` blocks are appended to the patch (`omo-explore` order 100
  through `omo-multimodal-looker` order 108), each setting `dsh-persona`
  `prefix:` to the same `!!js readFileSync(...)` expression. The `toolFilter`
  was dropped: a preset's plugin list *is* its tool catalog, so the deny list
  becomes structural. Three template groups (read-only A, writable B, vision C)
  follow the same pattern as `preset-tri-*`. The `persona:` field is removed
  from the 9 rows, and `agentPreset` on each row references the corresponding
  sub-preset id. See Todo 2 in `notepads/handover-v0.2.0-upgrade/learnings.md`.
- **atlas.md: transport-failure reuse rule added.** A new section
  `### 网络/提供商波动 → 复用同一 child，不冷启（MUST）` was inserted before the
  existing `### 禁止静默冷启` ban, so atlas reuses the same child on provider
  or network fluctuations instead of starting a cold replacement.

### Fixed

- **Removed duplicate `dsh-tool-subagent-control/list-agents` row.** The root
  `dsh-tool-subagent-control` entry already calls `registerListAgents(ctx)`, so
  the second row would double-register `list_agents`/`send_message`/`interrupt_agent`.
  Deleting it matches the upstream reference (`tri-agent`'s patch has exactly one
  `tool-subagent-control` row).

### The package check tool was updated for the new patch shape

`tools/check-package.mjs` A16 now expects 946 patch lines and 173 `- id:` rows
(instead of 540 and 40), and the `EXPECTED.version` moved to `0.2.0`.
`baseline/cordis.patch.yml` was re-derived, so `node tools/verify-patch.mjs`
reports `verdict: "IDENTICAL"` again.

### Verification extended to dsh 0.2.2-alpha.2

0.1.1 was verified on `0.2.1-alpha.1` — one 0.2.x build. This release was also
verified on `0.2.2-alpha.2` (the published DSH 0.2.2 alpha build) by a real
`--dump-config` run against a profile that registers this package as a bundle:
with no exemption present, the run exits 0, writes 0 bytes to stderr, and the
dump carries the preset with all 9 persona anchors and all 9 sub-presets. That
is still a claim about mount and anchor paths, not about persona bytes or preset
behaviour — no agent was invoked.

## [0.1.1] — 2026-10-14

**What this release is for.** 0.1.0 declared peer ranges that stopped below dsh 0.2, so a dsh 0.2.x
host reported the bundle as incompatible, skipped it, and still exited 0 — a failure visible only on
stderr. **0.1.1 widens those ranges so the bundle mounts on dsh 0.2.x with no exemption**, which is
the change most consumers will care about. It also adds two checks to the package tool and corrects
several documentation statements. Nothing in the preset's behaviour changes: the preset id, its
`order`, the personas and the patch are the same as 0.1.0.

Two gates were added to `tools/check-package.mjs` after 0.1.0 was released. They close
gaps that the existing assertions could not see, and they change what the tool reports:
it now runs **21** structural and license assertions rather than 19. The test suite is
unchanged at 55 tests, because the new gates are asserted by the tool itself and by the
existing negative-path cases rather than by new test files.

### Added

- A content-hash gate on `index.js` and `plan-aware-persona.mjs`: the tool asserts the
  SHA256 of each against a frozen value. A byte count is not enough for these two,
  because it is sensitive to length only — a swapped character, a changed identifier or
  a reordered token leaves the length identical and the file different, which is exactly
  the class of edit a formatter makes to a `.mjs`. Measured: flipping one byte of
  `plan-aware-persona.mjs` leaves it at 3685 bytes and changes its hash.
- An anchor-resolution gate: every internal markdown anchor — a link whose target begins
  with a `#` — in `README.md`, `README.zh.md`, `CHANGELOG.md` and `NOTICE.md` must
  resolve to a heading slug in the same document,
  using GitHub's own slug rule (lowercase; strip everything that is not a word
  character, a hyphen or whitespace; keep CJK; spaces to hyphens; repeated headings
  deduplicated with `-1`, `-2`). The rule was verified against `github-slugger` 2.0.0 on
  all 38 headings of the four documents with 0 disagreements.

### Fixed

- `README.zh.md`'s two badge links pointed at `#license` and `#peer-model` while the
  document's headings are `## 许可` and `## Peer 模型`, so both links landed nowhere.
  The links now match the headings. The headings were not renamed: they are the
  document's structure, and the English document's equivalent links were already
  correct.
- The `.gitattributes` scope entry was named in `NOTICE.md`'s mit-scope block and in the
  tool's expected scope set, but missing from the anchor list that resolves each entry
  against the block claiming it. It is now anchored like its ten siblings.
- `check-package.mjs`'s untracked-file failure message named the same directory once per
  spelling when `files[]` listed one directory under two spellings, so a reader saw
  `test/, test/` and had to work out that these are one directory and not two. Each
  offending directory is now named exactly once.

### The peer range now covers dsh 0.2.x — verified on one 0.2.x build

The 24 `@deepseek-ai/dsh-*` peer ranges were widened from `>=0.1.7-rc.2 <0.2.0` to:

```
>=0.1.7-rc.2 <0.2.0 || >=0.2.0-0 <0.3.0-0 || >=0.2.1-alpha.1 <0.3.0-0
```

The first clause is the range inherited from the upstream fork, so the previously supported line is
unchanged; the second and third add the 0.2 line. `@deepseek-ai/cordis` stays at `^4.0.1`. The
package `version` moves from `0.1.0` to `0.1.1` in this release, which is what carries the widened
ranges to consumers.

**Why the change.** The host decides whether a profile bundle loads with a semver range check over
the peers named `@deepseek-ai/dsh` or `@deepseek-ai/dsh-*`, evaluated with prereleases included
(`{ includePrerelease: true }`). The old range rejects `0.2.1-alpha.1`, so on that runtime the host
reported the plugin as incompatible, skipped the bundle, and still exited 0 — a silent failure
visible only on stderr. The widened range accepts that runtime, so no exemption is needed for it.

**What was verified, by experiment rather than by reading the range back.** On `0.2.1-alpha.1` —
the only 0.2.x build available, so this is one build and not a general claim — with the working tree
mounted as a local bundle and **no exemption present in the profile**, a `--dump-config` run exits
0, writes **0 bytes to stderr**, and carries the preset with `order: 11` and all **nine** persona
anchors, each resolving to a real file inside the mounted package. The same package with the old
ranges produces 1884 bytes of stderr and no anchors, so the widening is what removed the skip.

**What that does not prove.** It proves the anchor *paths* resolve, not that a persona's *bytes* are
intact — a persona that still existed but had been truncated would pass the same check. It proves
structural facts, not that the preset does anything, because no agent is invoked. And it is one
build.

**The re-entry condition is `0.3.0-alpha.1`.** The widened range rejects it, so a future runtime in
that line is skipped again, with the same incompatibility warning on stderr and the same exit 0.
The exemption remains documented and remains needed for that case and for the published `0.1.0`,
whose manifest still carries the old narrower range.

## [0.1.0] — 2026-10-11

0.1.0 is the first release of this repository; no earlier version was published. It carries the
package `@tacrine_f/oh-my-dsh-omo-fork-chs`, the `tri-agent` agent preset (Atlas orchestration plus
Prometheus planning) as a Simplified-Chinese fork, packaged for DeepSeek Harness as a Cordis bundle.
The preset id is `omo-fork-chs` and its `order` is `11`, so it sits beside
`tri-agent` and does not change the default preset. Having no predecessor on npm, it has no older
artifact to compare against and no upgrade path from one.

### Added

- The publishable bundle patch `cordis.patch.yml`: the preset declaration with its `plugins:` list.
  540 lines, 40 `- id:` rows including the 9 anchored subagent persona rows, and 11 rewritten sites.
- `plan-aware-persona.mjs`: the package entry, owning the single `deployment:persona-prefix` slot
  and choosing Atlas or Prometheus per assembly from the public `plan` session projection.
- `index.js`: the package root, intentionally empty and exported as `"."`, because the bundle's
  behaviour lives in `cordis.patch.yml` and in `./persona`.
- `personas/`: 11 persona documents, translated into Simplified Chinese. They are byte-identical to
  the source bundle they were vendored from.
- `baseline/`: a frozen snapshot of the pre-port patch, plus a sidecar that states what it proves
  and what it does not.
- `tools/`: the four zero-dependency CLIs (`port-patch.mjs`, `verify-patch.mjs`,
  `derive-baseline.mjs`, `check-package.mjs`) and the shared rules module `tools/lib/rewrites.mjs`.
- `test/`: the zero-dependency `node:test` suite, 55 tests.
- The CI and release workflows under `.github/`.
- The three licence documents: `LICENSE-MIT.md`, `LICENSE-SUL-1.0.md` and `NOTICE.md`.

### The documented rewrites

The bundle this fork was derived from was a link install whose patch named a machine-local package,
so its relative anchors resolved against the profile directory and it could not be installed
anywhere else. Turning it into a publishable patch applies exactly three rewrites, and
`tools/verify-patch.mjs` asserts exactly the same three:

1. **The package self-reference** — the plugin row `name: '<pkg>/persona'` is re-pointed at this
   package (one occurrence), so the persona plugin resolves from the installed package rather than
   from one machine's profile.
2. **The nine persona path anchors** — every
   `fileURLToPath(new URL('./node_modules/<local pkg>/personas/<file>', baseUrl))` becomes
   `join(dirname(createRequire(baseUrl).resolve('<pkg>/package.json')), 'personas', '<file>')`, for
   the 9 anchored subagent rows.
3. **The header comment** — the single occurrence of the pre-port package name in the patch's
   header comment is rewritten to this package's name.

**No `agentOptions` stripping is involved.** The chs patch carries no `agentOptions` key at all: the
token appears only in prose, once in the header comment and once inside the Chinese `description`
text, and never as a YAML key. The English fork needed such a step, and this one must not grow a
no-op one.

`git diff --no-index -U0` between the source patch and the published one yields exactly 11 hunks,
each one deletion and one insertion on the same line number, which is what makes 11 the number of
rewrite sites.

### License

This repository is dual-licensed, and the two licences are not alternatives you may choose between:
each file is covered by exactly one of them. It is not MIT-only.

- `LICENSE-SUL-1.0.md` is the byte-for-byte copy of the upstream terms, SHA256
  `B61AC928F152D13517328263E6BEE9175B928F9AB696A2D2CA2B6CFD961DDC32`, and it covers the
  upstream-derived content: `personas/`, `cordis.patch.yml`, `plan-aware-persona.mjs`, `index.js`
  and `baseline/cordis.patch.yml`.
- `LICENSE-MIT.md` covers our own work: `tools/`, `test/`, `.github/`, `baseline/README.md`,
  `package.json`, `.gitignore`, `.gitattributes`, `README.md`, `README.zh.md`, `CHANGELOG.md` and
  `NOTICE.md`.
- `NOTICE.md` is the authoritative declaration: the prominent modification notice, the upstream
  attribution, the free-of-charge and non-commercial statement, the unofficial-fork statement, and
  the machine-readable licence scope mapping.

The upstream terms are the **Sustainable Use License 1.0**, which is a **source-available** licence
and **not** an OSI-approved open source licence. It permits use, copying, distribution and derivative
works only for your own internal business purposes, or for non-commercial or personal use, and it
permits distribution only if you do so **free of charge** and for **non-commercial** purposes. It is
**non-sublicensable**, which is why the MIT licence covering our own files cannot be extended over
the upstream-derived ones, and why `LICENSE-SUL-1.0.md` must travel with every copy.

The upstream licence relied upon is the Sustainable Use License 1.0 of `oh-my-openagent` (formerly
`oh-my-opencode`), as received at upstream commit `3c711483856207ef530c09d062fa9077c225debbe`
(upstream version 5.0.1).

This repository is an **unofficial fork**. It is not affiliated with, endorsed by, or sponsored by
the upstream project or its author. `package.json` `license` is `SEE LICENSE IN NOTICE.md`, because
SUL-1.0 is not an SPDX identifier and this package is dual-licensed. `files[]` ships
`LICENSE-MIT.md`, `LICENSE-SUL-1.0.md` and `NOTICE.md` instead of a bare `LICENSE`, because a bare
`LICENSE` would make GitHub badge this SUL-1.0-dominant repository as MIT.

### Notes

- Every `@deepseek-ai/*` package the patch mounts is a `peerDependency`: 24 entries ranged
  `>=0.1.7-rc.2 <0.2.0`, plus `@deepseek-ai/cordis` at `^4.0.1`, 25 in total. There are no regular
  runtime `dependencies` and no `devDependencies`, so the package stays peer-only and the check
  pipeline stays zero-dependency.
- That range excludes dsh 0.2.0 and above, matching the upstream fork. On such a host the plugin is
  reported as incompatible, the bundle is **skipped**, and the command **still exits 0**, so the
  failure is silent unless stderr is read: the preset never appears in a config dump. A consumer on
  that version must either use a dsh inside the declared range or grant the exact-version exemption
  with `dsh plugin allow-version "<pkg>@<version>" --dsh-version <version> --accept-risk`, which is
  the host's own escape hatch and carries the risk the host warns about. On a runtime inside the
  declared range the preset mounts and composes correctly, including all nine persona anchors. This
  is inherited from the upstream fork and is not specific to this localization. **Superseded — see
  the Unreleased section "The peer range now covers dsh 0.2.x": the 24 peer ranges were widened
  after this section was released, so the sentence above describes 0.1.0 as published and no longer
  describes the current manifest.**
- `exports` keeps `"./package.json"`, because the nine persona anchors locate the package directory
  through `createRequire(baseUrl).resolve('<pkg>/package.json')`. Without that export they fail with
  `ERR_PACKAGE_PATH_NOT_EXPORTED` at mount time.
- The published patch sets **no** default preset and carries no machine-local rows. Setting
  `agent-preset-registry.default: omo-fork-chs` is a post-install edit, as is pinning a model route
  for the multimodal subagent row.
- `baseline/` is a **frozen snapshot**, not an independent original. It is byte-identical to the
  source patch it was derived from, and the derivation proves the port is **reproducible**; it does
  **not** prove the content is correct. The prior evidence for content correctness is the
  machine-local `omo-fork-chs-*` evidence set, whose checkers are not shipped with this package.
- This repository coexists with the English fork `Tacrine/oh-my-dsh-omo-fork`. They are separate
  repositories with separate packages, preset ids and scope mappings, and neither affects the other.
- A missing or empty persona file fails the mount by design, naming the file in the error.

[Unreleased]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/releases/tag/v0.3.0
[0.2.3]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/releases/tag/v0.2.3
[0.2.0]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/releases/tag/v0.2.0
[0.1.1]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/releases/tag/v0.1.1
[0.1.0]: https://github.com/Tacrine/oh-my-dsh-omo-fork-chs/releases/tag/v0.1.0