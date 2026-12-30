# 更新记录

## [4.0.0] · 2026-12-30

- Engineering Team 更名为 Web Team。团队目录改为 `squads/web/`，场景和构建参数改用 `web`，项目包后缀改为 `Web.zip`。协调器仍为 `Tony`，六个岗位的标识、职责和权限不变。
- 个人入口从 `squad-engineering` 迁移至 `squad-web`。已有安装按[个人包](PERSONAL.md#单岗与组队)、[项目包](PROJECT.md#4-升级减选撤回和回滚)或 [Orca 映射](ORCA.md#2-确认用户选择的配置)核对旧入口。回退时使用旧版包和对应的安装记录。

## [3.5.1] · 2026-12-30

- 补齐 Desktop Squad 的 Orca 固定 Bot 适配。Ada 负责协调，客户端架构与运行时、图形、桌面 UI、AI 与自动化、独立质量五个专岗沿用桌面小队定义。
- 已使用 Orca 的用户可按[接入说明](ORCA.md#为既有安装增选桌面小队)增选桌面小队，原有两队映射继续有效。示例目录须替换为本机实际 Bot 目录。
- 个人包和项目包的岗位、调用名、工具权限与团队技能保持不变。安装这些包不会自动创建 Orca Bot。

## [3.5.0] · 2026-12-30

- 新增 Desktop Squad。桌面研发总控 `Ada` 按需协调客户端架构与运行时、图形、桌面 UI、AI 与自动化和独立质量岗位。团队遵循目标项目的技术选型和开发指南。
- 个人包新增 `squad-desktop`，可与 `squad-engineering`、`squad-godot` 共存。桌面项目可选择 `desktop` 交付场景或 `desktop-review` 只读评审场景。已有安装按[个人安装说明](PERSONAL.md#单岗与组队)核对重名并增选团队。
- 三队的 18 份岗位说明统一写明职责、判断、边界和交付依据。交付阶段的实施与验收补充单独维护。详见[岗位文案规范](skills/agent-squad-maintenance/references/definitions.md#岗位文案规范)。
- 已有岗位标识、工具权限与 Orca 映射保持不变。桌面小队不新增专用技能、MCP 服务或 Orca 固定 Bot。

## [3.4.0] · 2026-12-30

- **调用名迁移**。Codex 个人包和 Antigravity 中的研发总控改用 `Tony`，游戏制作人改用 `Kojima`。依赖旧 `name` 的调用须更新。岗位文件路径、Claude Code 项目标识、团队入口及 Orca 自定义映射保持不变。详见[个人安装](PERSONAL.md#单岗与组队)与[项目安装](PROJECT.md)。
- 范围明确的低风险短任务由协调器提出方案，用户确认后在已有权限内直接执行。只评方案时不写入文件，也不运行工程或测试。
- Godot 小队依据目标项目的架构、目录、平台及验证办法工作。专业岗位区分规则、画面和试玩证据。公共技能与岗位提示明确执行主体、授权条件和未测范围。
- 自动检查覆盖岗位、引用、工具权限及分发一致性。通用性由审查者结合实际项目约定判断。

## [3.3.0] · 2026-12-29

- 个人包新增可选规则 `chrome-testing`，提醒 Agent 在 macOS 上获准启动 Chrome 或 Chromium 做自动化测试时，使用 `--use-mock-keychain` 和独立、可丢弃的测试资料目录。连接已有实例前先核实隔离情况。
- 可按客户端和账号单独导入规则，无需安装团队。默认安装团队不写全局规则。已有团队、项目包和 Orca 配置无需为此重装。请按同版个人包内的 `personal/IMPORT.md` 预览、确认和撤回，详见[个人安装](PERSONAL.md)。

## [3.2.0] · 2026-12-28

- 个人团队技能统一安装在 `~/.agent-squad/skills/`。默认独立使用，也可由 Magpie 直连分发。升级前先核对旧入口及 Bot 引用，切换时保留原件。详见[个人安装](PERSONAL.md)。
- Codex 个人岗位可按名独立调用。Antigravity 个人专岗也可选为主角色。
- 个人游戏团队扩展为六岗，包含设计、制作和独立验收。原三岗只读项目包继续保留。升级前先阅读[个人安装](PERSONAL.md)核对范围。
- Orca 支持按岗安装技能、追加本机说明和保留自管工程原则。同一技能的各份副本按目标区分。同步时发现未知岗位配置项会停止，升级前请检查本机映射。

## [3.1.0] · 2026-12-28

- 一支小队一个目录。新增团队只需在 `squads/<队名>/` 中提交定义和资料。用 `--squad <队名>` 单独预览，完整打包会检查公开名称和安装目标冲突。
- 两支内置团队的客户端岗位名、场景 ID、安装目标和 Orca 映射键保持不变。已安装的个人包和项目包无需因源码迁移而重装。
- 维护自定义团队时，按[共建指南](CONTRIBUTING.md)将 3.0.0 的源码迁移至 `schemaVersion: 4`。一起更新构建脚本、清单和维护技能，先生成预览并对比旧包。
- 生成前检查岗位和流程中的本地文件链接，包括引用块内的定义。导入指南列出技能脚本和非 Markdown 附件，ZIP 内的文件默认无执行权限。
- Orca 复用会话前核对工作区归属和回合结束时间。检查 Codex 通道时读取 TOML 顶层配置。升级时请完整复制 `squad-orchestration` 目录，包含随附的解析库。

## [3.0.0] · 2026-12-28

- 同一套职业定义可用作通用 Markdown 团队、个人多团队配置和项目单团队配置。提供软件研发六岗与 Godot 界面方案评审三岗。Orca 保留完整十二岗适配。
- 新增独立的维护 Skill，支持自然语言维护团队、岗位和能力来源。交接时核对原始证据和停写状态。
- 同步与预览检查路径、托管标记和公开文件。备份原模式并记录本次写入，失败时有条件回退。

### 从 2.1.0 升级

- 源清单升级为 `schemaVersion: 3`。脚本、清单与内容必须来自同一版本。旧脚本可能直接复制不完整的职业片段。`role.json` 和完整 Orca 套件改由 `--orca-preview` 生成。详情见 [Orca 导入手册](ORCA.md)。
- `sync.mjs export` 只显示待审核差异。原镜像不再接受写入。保留旧映射、个人修改、记忆和原始安装记录。先预览并核实文件归属。
- 2.1.0 没有原生个人包或项目包。首次使用请读[接入说明](IMPORT.md)。无需迁移生产 Bot。

## [2.1.0] - 2026-12-27

### Added
- **`runtime_inspect.mjs` 支持只读查看当前上下文大小与自动压缩次数**：支持从本地 Codex rollout 与 Antigravity transcript 中只读解析当前上下文占用、窗口上限与已自动压缩次数，挂载到 `inspect.context` 与 `preflight.callerContext`（不支持的引擎或日志缺失时返回 `unknown`，不会阻塞流程），并在 `tests/runtime_inspect.test.mjs` 新增 5 组离线单元测试。
- **下游对话与 Worker 清晰命名规范**：新建的下游任务对话统一按 `<项目 · 任务>` 命名（`SEND_NEW` 自动使用 `--subject`，跨平台 `EXPLICIT_LAUNCH` 与 `worker-start` 后配合 `orca chat rename` 命名），解决 Orca 界面标题被 `──── From: ORCA_SESSION_ID:...` 截断的问题。

### Changed
- **总控换新对话改为按上下文大小与自动压缩次数判断**：在 `skills/squad-orchestration/` 中明确区分总控与下游执行者的上下文管理——总控按绿/黄/红三档判断（未压缩或压缩 1 次且低于 60% 时不主动提示，继续当前对话；压缩 1 次且达到 60%–80% 时在当前阶段完成后建议换对话并给出启动 Prompt；压缩 2 次及以上或达到 80% 时在完成手头步骤后立即整理交接），与下游执行者 `<200k` 的分片控制明确分开。
- **全套协作文档与角色设定瘦身、去重并改写为清晰直白表述**：精简 `skills/squad-orchestration/`、12 个角色 `SOUL.md` 及 `memory/engineering-principles.md` 中的重复规则和生硬表述，让总控与各专职岗位职责更清晰易读。
- **更新两位总控默认名、修复 Godot 版本描述漂移并补齐防回归规则**：通用软件研发小队总控默认名更新为 `Tony桑`，Godot 游戏小队总控默认名更新为 `Kojima桑`；统一 Godot 版本基线描述为 `4.6+`（以本机实测稳定版本为准），同步更新 `scripts/check.mjs` 的标题一致性与防回归规则，并更新 `squad.manifest.json`（`version: "2.1.0"`）与 `README.md`。

## [2.0.1] - 2026-12-27

### Added
- **Coordinator phase-boundary session handoff & reusable startup prompt template** in `skills/squad-orchestration/references/roles-and-routing.md` (`## 总控阶段切窗与交接（Coordinator 会话边界）` & `### 通用启动 Prompt 模板`): defines clear split boundaries (verifiable milestone transitions or approaching the 200k context threshold, avoiding over-splitting), a 4-step phase-close checklist (confirm write-stop and close finished downstream chats/workers, update `status.md` handoff entry and mother Item, brief Owner, emit a single copy-pasteable next-phase startup prompt and stop in the current session), and fresh specialist session startup in the next phase.
- **Downstream specialist chat & Worker close-on-done hygiene** in `skills/squad-orchestration/references/roles-and-routing.md` (`### 下游对话与 Worker 用完即关（防 UI 与 48h 注入堆积）`): requires Coordinators to close one-off read-only chats (`orca bot chats close`) immediately after sign-off, close batch implementation chats once approved/replaced/phase-closed, and release retained completed Workers (`orca orchestration worker-release`) while never closing active/pending chats, Home Chat, or group chats.
- **Anti-duplication & role-boundary regression gates in `scripts/check.mjs`**: blocks copying full phase-handoff / startup-prompt / close-on-done protocol blocks or cleanup CLI commands into any role's `SOUL.md` or `memory/engineering-principles.md`, verifies concise phase-handoff and close-on-done triggers in Coordinator `SOUL.md`, and prevents specialist `SOUL.md` / `memory/engineering-principles.md` from mixing in Coordinator phase-switching or close-on-done rules (alongside the existing `SOUL.md <= 25` line cap, hygiene, link, and unit test gates).

### Changed
- Kept `roles/coordinator/SOUL.md` (17 lines) and `roles/godot-producer/SOUL.md` (18 lines) lean by adding only a concise phase-handoff & close-on-done trigger bullet pointing to `squad-orchestration` rather than duplicating protocol specs or prompt templates.
- Aligned `skills/squad-orchestration/SKILL.md` (step 9 and reference index), `skills/squad-orchestration/references/gates-and-safety.md` (`status.md` single handoff entry), `squad.manifest.json` (`version: "2.0.1"` and `squad-orchestration` description), and `README.md` with the `v2.0.1` phase-handoff and close-on-done workflow.

## [2.0.0] - 2026-12-26

### Breaking Changes
- **v2 Coordinator-side runtime verification paradigm**: Replaced v1's recipient turn-1 self-check and handoff config headers with **Coordinator-side `runtime_inspect.mjs preflight`** before dispatch, zero-probe clean dispatches, and Coordinator-side read-only `check` before high-risk/Cross Review/QA sign-off. Specialists no longer load `squad-orchestration` or run verification scripts on turn 1.
- **Value-triaged autonomous convergence replaces fixed 1-round bugfix cap**: Abolished v1.3.1's hard 1-round pure-bugfix cap in favor of **L1/L2/L3 business & architectural root-cause triage** (L3 low-probability edge/non-business items are non-blocking observations by default), **root-cause-first refactoring** (fix flawed plans cleanly in a fresh session instead of stacking patches), and a **dynamic convergence circuit breaker** (hard-stop for Owner review after 2 non-converging rounds on the same root cause or >3 total fix rounds on the same batch).
- **Multi-squad manifest `schemaVersion: 2`**: Upgraded `squad.manifest.json` from a single 6-Bot schema (`schemaVersion: 1`) to a multi-squad schema (`schemaVersion: 2`) with top-level `squads`, per-role `squad`, and per-skill `scope`/`squads`.
- **`v1.3.x → v2.0.0` atomic upgrade requirement**: Because specialists no longer self-verify on turn 1, upgrading from `v1.3.x` to `v2.0.0` **must** update the Coordinator, all specialists in the squad, and `skills/squad-orchestration/` together in a single pass via `IMPORT.md` or `node scripts/sync.mjs apply` (do not half-upgrade).

### Added
- **Godot 4.x Game Dev Squad (6 Bots)** under `roles/`:
  - `godot-producer` (Coordinator / 游戏制作人, default `好好先生`), `godot-game-designer`, `godot-engine-architect`, `godot-gameplay-engineer`, `godot-ui-techart-engineer`, and `godot-qa-engineer` (each with `SOUL.md`, `role.json`, and `memory/engineering-principles.md`).
- **6 public Godot 4.x collaboration & role Skills** in flat top-level `skills/` (directly discoverable via `npx skills add wh1teAlter/orca-squad`):
  - `godot-squad-protocol` (vertical slice M0–M2, serial Batch 0 contract lock, single-writer `.tscn`/`.tres`, L1–L4 gates, Owner Playtest Gate), `godot-game-design`, `godot-architecture`, `godot-gameplay`, `godot-ui-techart`, and `godot-qa`.
- **`runtime_inspect.mjs preflight` & F1/F2/F3/O3 hardening**:
  - New `preflight --target-bot <name> [--session <sid>]` and `preflight --target-worker` subcommands reading local `profile-state.db` (`orca-profile-index.json`), active `orca account list --json`, and top-level Codex `config.toml` `model_provider` to emit exact `HOT_RESUME`, `SEND_NEW`, `EXPLICIT_LAUNCH`, or `WORKER_START` dispatch arguments.
  - Added fail-closed guards for active drifted/incomplete sessions (F1), hot-resume account/provider switching (F2), shared group-chat hot-resume rejection (F3), and double Antigravity effort suffix rejection (O3).
  - Merged all `preflight` and F1/F2/F3/O3 offline regression tests into `tests/runtime_inspect.test.mjs` alongside all 13 existing `inspect`/`check` unit tests (cross-platform safe on macOS & `ubuntu-latest` Node 24).
- **Multi-squad `scripts/sync.mjs` & decoupled zero-private-literal `scripts/check.mjs`**:
  - `sync.mjs` unifies `resolveActiveSquads()` so `mapping.enabledSquads` filters **both** Skills and Roles consistently (explicitly rejecting empty `enabledSquads: []`), derives required Skills automatically from mapped roles, supports explicit `mapping.skills` and optional `skillTargetOverrides`, and preserves backward-compatible `diff`/`apply`/`export` with `TECH_SKILL_SLOT` round-tripping; added offline `tests/sync.test.mjs`.
  - `check.mjs` decouples public structural gates from maintainer private wordlists (zero personal/org/employer literals anywhere in the public repo including `scripts/check.mjs` itself): enforces absolute home-path blocking, `~/` allowlist (`~/.orca/`, `~/.agents/`, `~/.claude/`, `~/.codex/`, `~/.config/`), case-insensitive generic email blocking (allowing only RFC 2606 & GitHub noreply domains), strict `roles/<slug>/` & top-level `roles/`/`skills/` manifest whitelists, per-squad single-Coordinator invariants, v2 specialist anti-regression (`!includes('完成本回合四项运行配置核验')`), Godot role skill references, non-nil UUID detection, optional external private banned terms via gitignored `local.mapping.json` (`bannedTerms`) or `ORCA_SQUAD_EXTRA_BANNED_TERMS`, and runs all `tests/*.test.mjs`.

### Changed
- Upgraded all 5 managed files in `skills/squad-orchestration/` (`SKILL.md`, `references/{runtime-check,roles-and-routing,gates-and-safety}.md`, `scripts/runtime_inspect.mjs`) to v2.
- Updated all 6 engineering squad roles (`coordinator`, `product-manager`, `architect`, `frontend-engineer`, `backend-engineer`, `qa-engineer`) to v2 `SOUL.md` & `memory/engineering-principles.md` (with generic Linter/gate principle in `coordinator` and `squad: "engineering"` + calibrated `recommendedSkills` in `role.json`).
- Updated `local.mapping.example.json`, `README.md`, and `IMPORT.md` for dual-squad selection, 12-Bot mappings, and `v2.0.0` `preflight` verification.

## [1.3.1] - 2026-12-25

### Changed
- Added the single-source-of-truth **auto 1-round pure-bugfix & hard-stop gate** in `skills/squad-orchestration/references/gates-and-safety.md`: allows at most 1 automatic targeted fix round (`auto_bugfix_round: 0 → 1` tracked in `status.md` and the mother Item) for pure implementation/test bugs that do not alter approved plans, public contracts, permissions, migrations, or authorized write scope, followed by re-freeze and fresh-context independent Cross Review (plus same-baseline QA when triggered); hard-stops for Owner decision if round 1 is still non-`PASS`, or immediately at round 0 on `BLOCK`, plan/contract/scope changes, baseline drift, or Owner override.
- Updated `skills/squad-orchestration/SKILL.md` (`## 非通过处理与停止铁律`) with a concise summary pointing to `references/gates-and-safety.md`.
- Aligned `roles/coordinator/SOUL.md` boundary #2 with the 1-round pure-bugfix auto-remediation and hard-stop rule.
- Bumped `squad.manifest.json` version from `1.3.0` to `1.3.1` (and updated the upgrade example tag in `README.md`).

## [1.3.0] - 2026-12-25

### Added
- Pure zero-dependency Node.js ESM (`.mjs`, Node 22.5+ / 24) implementations replacing all Python tooling:
  - `skills/squad-orchestration/scripts/runtime_inspect.mjs` using built-in `node:sqlite` (`DatabaseSync(dbPath, { readOnly: true })`) with RFC 8259 strict duplicate-key JSON parsing, `codex`/`antigravity`/`claude` adapters, and clean JSON stdout.
  - `scripts/sync.mjs` (preserving `diff`/`apply`/`export`, automatic backup, `techSkill` unrendering, executable bit preservation for `.mjs`, and non-destructive legacy `.py` notices).
  - `scripts/check.mjs` (preserving hygiene, de-branding, manifest/link/SOUL-cap gates, plus obsolete `.py` file & stale-reference checks, invoking `node --test tests/runtime_inspect.test.mjs`).
  - `tests/runtime_inspect.test.mjs` using native `node:test` + `node:assert/strict`.
- `runtime_inspect.mjs` session inspection enhancements:
  - Top-level `sessionIdent()` accepting both standard `<uuid>` and Orca shared group-chat `bot-group-member-<uuid>` IDs while keeping internal `threadId`/`nativeId`/`turn_id` strictly pure UUIDs.
  - Read-only `idleSeconds` and `lastTurnAt` metadata (`0` when `active === true`; otherwise preferring `lastTurn.at` with `updatedAt` fallback; never reading conversation text or transcripts).
  - Safe shared group-chat UI model-switch fallback for Antigravity when `options.model` is absent: requires explicit `options.effort` matching the `resumeCursor.model` compound suffix verbatim (blocks on silent downgrade, null/missing cursor, or non-group sessions).
- Orchestration spec upgrades (single source of truth in `skills/squad-orchestration/references/`):
  - Hot-resume vs fresh-session policy in `roles-and-routing.md`: mandatory fresh sessions at phase boundaries (PR/commit/merge, new batch, Cross Review/QA), 45-minute (`idleSeconds < 2700`) threshold for same-batch rework, and specialist exploration isolation.
  - Shared group-chat dual-track routing in `roles-and-routing.md` (background `orchestration send --to bot:<name> --type question` without `--chat`, `@Bot` only for public replies, no cross-chat `--chat` from group chats, `worker-start` or non-group project chat for implementation/independent Review/QA, and `ORCA:ITEMS` mother-item reply flow).
  - Coordinator lightweight explicit `effort=high` authorization in `runtime-check.md` (fresh Worker/chat only, strictly risk/determinism-based rather than file count, locked original `effort` for design/contracts/security/Review/high-risk QA, audit line + escalation circuit breaker).
- Mandatory post-import `orca bot set` default pinning step for all 6 Bots in `IMPORT.md` to prevent Home Chat and shared group-chat silent downgrade.

### Changed
- Migrated `.github/workflows/check.yml` from Python 3.12 to `actions/setup-node@v4` (Node 24) running `node scripts/check.mjs`.
- Aligned `gates-and-safety.md`, `SKILL.md`, `roles/coordinator/SOUL.md`, `roles/*/memory/engineering-principles.md`, `README.md`, and `squad.manifest.json` (`1.3.0`) to the new rules and `.mjs` CLI commands without duplicating rule tables.

### Removed
- Deleted legacy Python scripts and test suite (`skills/squad-orchestration/scripts/runtime_inspect.py`, `scripts/sync.py`, `scripts/check.py`, `tests/test_runtime_inspect.py`).

## [1.2.0] - 2026-12-25

### Added
- Cross-platform specialist Bot routing in `roles-and-routing.md`, `runtime-check.md`, and `roles/coordinator/SOUL.md`: when a specialist Bot's default engine differs from the active target runtime, Coordinators launch a matching-engine chat inside the Bot's own `folder:<id>` workspace (`orca agent launch --worktree folder:<id> --surface chat`) and send structured mail via `orca orchestration send --to bot:<name> --chat <id>`, preserving full `SOUL.md`/`MEMORY.md` identity without altering `bot.json` or falling back unnecessarily to generic Workers.
- Compound `<model>-<effort>` normalization and strict `resumeCursor.model` cross-check in `runtime_inspect.py` for Antigravity chats created via `orca agent launch`, plus offline unit tests in `tests/test_runtime_inspect.py`.

### Changed
- Narrowed default `symlinkTargets` in `local.mapping.example.json` to `["~/.claude/skills"]` since Antigravity and Codex natively discover `~/.agents/skills/`.

## [1.1.0] - 2026-12-25

### Added
- Standardized external local task blackboard layout (`status.md`, `plan.md`, `batches/b<N>-<slug>/`, `debug/{scripts,logs}/`, optional `inventory.tsv`) inside `gates-and-safety.md` for seamless multi-phase handoffs without polluting business repos.
- Added 5 effort-preserving context & cost guardrails (`<200k` diff-first slicing, disk-backed logs/scripts, front-loaded batched checks, strict on-demand QA + non-overlapping read sets, concise reports).
- Added 25-line SOUL bloat guard in `scripts/check.py`.

## [1.0.0] - 2026-12-25

### Added
- Initial portable Orca 6-Bot Squad template (`coordinator`, `product-manager`, `architect`, `frontend-engineer`, `backend-engineer`, `qa-engineer`).
- Global shareable `skills/squad-orchestration/` (10-step default R&D workflow, native Orca routing, unified workspace protection & QA gates, multi-engine `runtime_inspect.py` supporting `codex`, `antigravity`, and `claude`).
- Optional `skills/knowledge-retrospective/` skill for verified, deduplicated engineering memory distillation.
- Declarative `squad.manifest.json`, Agent-driven `IMPORT.md`, README copy-paste import prompt, and maintainer `scripts/sync.py` & `scripts/check.py`.
