# Orca 运行配置检查

本检查仅用于 Orca 协调器管理的任务。独立客户端按当前宿主权限与会话记录核对，跳过以下步骤。

协调器核实实际生效的配置与当前会话用量。受委派岗位只处理任务本身，无需重复查询配置。未经授权，执行者不得变更引擎、渠道、模型或推理强度。

## 4 项配置与一致性规则

每次跨岗位派发必须明确并检查以下 4 项实际生效值：

1. **`agent`**：Orca 运行引擎（`codex`、`antigravity`、`claude`）。
2. **`provider`**：底层提供方或账号路由（如 Codex `model_provider`、Antigravity `agy-login`、Claude 账号路由）。
3. **`model`**：完整模型 ID，保留渠道前缀与后缀（如 `<channel>/<model-id>` 或官方模型 ID）。
4. **`effort`**：推理档位（如 `xhigh`、`high`、`medium`）。

**一致性规则：**
- **默认继承**：新派发、继续执行、重试、独立审查与 QA 默认沿用发起对话当前回合的四项实际值。
- **低风险任务可选的推理强度 `high`**：
  - 仅允许在**新建 Worker**（`worker-start`）或**新建专职对话**（`agent launch`）时显式降为 `high`（参数由 `preflight` 生成：Codex/Claude 传 `--model <model> --effort high`，Antigravity 传 `--model <model>-high` 且不传 `--effort`）。不得自行更换 `agent`/`provider`/`model`，不得把现有 `xhigh` 会话改为 `high`。
  - **按风险与确定性划分**：方案/架构设计、公共契约、权限/安全/状态机/并发/迁移/核心规则实现与排障、**所有独立审查与高风险 QA**、用户指定的档位一律保持原 `effort`。已获授权且步骤明确的提交、推送、创建 PR、无冲突合并、按清单验证、局部修改和只读查询允许将推理强度设为 `high`（获准留档时记录理由。任务复杂度超出预期时，执行者暂停并报告协调器）。
- **按岗指定配置**：用户明确指定某岗位固定用某种引擎或模型时，在 `preflight` 显式传入全部 4 项（`--agent`/`--provider`/`--model`/`--effort`）。
- **不允许的配置**：4 项都必须是非空明确值，禁止 `default`/`inherit`/`auto`/`unknown`/`null`/`none` 或自动路由。配置不符、缺少证据、账号冲突或目标暂停时，协调器返回 `BLOCK`，不得降低推理强度、切换服务提供方或修改 Bot 的默认设置。
- **免检情况**：用户在当前对话直接交办的任务以当前对话为准。暂停、停止和原路报告故障不受配置检查限制。

## 协调器检查流程

1. **委派前（协调器执行一次 `preflight`）**：
   - 自动读取当前对话的 4 项配置与当前上下文用量（`callerContext`），核对本机活跃账号与默认 `provider`。
   - 复用原对话（传 `--session`）要求 Bot 和会话的本地工作区明确且一致。最后一回合须已结束（`settled`），结束时间有效且不晚于当前时间。缺少这些依据、工作区不符或会话仍在运行时，协调器停止委派。不能用记录更新时间证明已停写。
   - Codex 还要核对本机最新回合日志。日志未结束、缺少关键记录或与会话记录矛盾时停止派发。确认回合结束后，4 项配置符合预期且空闲少于 2700 秒时返回 `HOT_RESUME`。过期或已结束的旧会话与目标配置不匹配时才选择新会话。
   - 新建 Bot 会话前，检查器读取 `profile-state.db` 的默认设置。配置一致时返回 `SEND_NEW`，否则返回 `EXPLICIT_LAUNCH` 及精确的 `orca agent launch` 参数。
   - 仅[通用 Worker 例外](orca.md)可指定 `--target-worker`。必须提供列明的 `--exception` 和单行 `--reason`，缺少或无效则 `BLOCK`。通过后返回 `WORKER_START`、`target.exception`、`target.reason` 和启动参数。协调器核实事实并在派发和进度中保留理由。预检不会启动任务或写入事项。
2. **发送任务时**：协调器按 `preflight` 的结果发送任务，不附加探测消息、配置检查命令或读取本技能的要求。
3. **验收前的复核**：
   - **高风险批次、所有独立审查与独立 QA**：接受结论前，由协调器按下文示例 3 传入四项配置和会话 ID，执行一次只读 `check`（Worker 优先核对 `worker-show --json --full` 的 `startOptions.launch.effective` 与 `startOptions.runtime`，Codex 需要确认 `model_provider` 时按示例 3 补做完整核对）。发现运行中配置发生非预期变化时，本次结论无效，协调器向用户报告。
   - **中低风险常规任务与 45 分钟复用**：委派前的 `preflight` 已核验，签收前不重复检查。

## 本地只读脚本用法与上下文用量读取

从已加载 `SKILL.md` 所在目录定位 `scripts/runtime_inspect.mjs`。需 **Node.js 24**，支持本机 macOS Orca 的 `codex`、`antigravity`、`claude`。运行时依赖随技能分发的 `scripts/vendor/smol-toml.cjs`，无需安装 npm 依赖。检查 Codex 时只采用 TOML 顶层的 `model_provider`。配置文件不存在或顶层未声明时采用默认值，解析失败时阻断。

~~~sh
# 1. 委派前检查（新会话或 45 分钟内复用的会话）
node '<skill_dir>/scripts/runtime_inspect.mjs' preflight \
  --target-bot '<Bot名>' [--session '<candidate_sid>'] [--effort high]

# 2. 仅限已核实的例外，例中还须在启动时指定 --worktree new-child
node '<skill_dir>/scripts/runtime_inspect.mjs' preflight \
  --target-worker --exception new-child --reason '两个版本必须在新建的隔离工作树中分别验证。'

# 3. 高风险批次 / 独立审查 / 独立 QA 签收前由协调器复核
node '<skill_dir>/scripts/runtime_inspect.mjs' check \
  --agent '<agent>' --provider '<provider>' --model '<model>' --effort '<effort>' \
  --session '<target_sid>'

# 4. 查看当前或指定对话（兼容群聊 bot-group-member-<uuid>）的 4 项配置、空闲时长与上下文用量
node '<skill_dir>/scripts/runtime_inspect.mjs' inspect [--session '<session_id>']
~~~

- **上下文大小与压缩次数读取**（见 `inspect` 返回的 `context` 与 `preflight` 的 `callerContext`，用于协调器判断是否需要换新对话）：
  - 字段：`{ tokens, compactions, compactThreshold, zone, source }`，其中 `zone` 为 `green` / `yellow` / `red` / `unknown`。
  - 读取来源：Codex 读 rollout `.jsonl` 最新 `token_count` 的 `input_tokens` 与 `compacted` 次数。Antigravity 读当前对话 `transcript.jsonl` 最新 `input_tokens + cache_read_tokens` 与 `CHECKPOINT/DONE` 次数（压缩上限优先读 `ORCA_CONTEXT_COMPACT_THRESHOLD` / `AGY_CLI_AUTO_COMPACT_OVERRIDE`，默认 `500000`）。
  - **缺失不报错**：本地日志不存在或引擎未支持时返回 `unknown`（数值为 `null`），**绝不影响 4 项配置检查或触发 `BLOCK`**。
- **网关前缀与输出格式**：若自定义网关 provider 要求模型 ID 必须带 `<channel>/` 前缀，可通过 `ORCA_CHANNEL_REQUIRED_PROVIDERS`（逗号分隔）开启校验。`stdout` 始终输出纯 JSON，阻断时向 `stderr` 输出 `BLOCK: <reason>` 并退出码 `1`。

## 只读边界与限制

- 脚本只读查询本机 Orca 会话库（`agent-session-domain.db`）、活跃 profile 库（`profile-state.db`）、Codex 活跃账号 `config.toml`、`orca account list --json` 及本地会话日志文件，不修改这些数据。脚本会在本地解析可能含对话正文的会话日志，按需提取配置和用量。输出不包含对话正文、密钥或完整环境变量。脚本只读取已核实的本机日志路径。
- 非 macOS、远端机器、未支持引擎或配置信息不完整时保守返回 `BLOCK`。远端 Worker（`--on <server>`）改用 `worker-show --json --full` 原生 `startOptions` 作为依据。
