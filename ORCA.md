# 在 Orca 导入和升级固定 Bot

本手册只用于用户主动选择的 Orca 固定 Bot。其他应用请先读[通用接入指南](IMPORT.md)。

以下五步只用于明确选择 Orca 的用户。`node scripts/sync.mjs export` 与 `export --dry-run` 均只输出候选差异，返回 1 表示有差异或缺件。先审核再选择性合并到对应源文件，不直接回灌 Bot。`apply` 和它的预演都会先检查整批目标。旧 `mirrorTargets` 只允许用 `diff` 查看，存在镜像配置时整批停止。不得自行改动用户映射。

本文件面向执行导入或升级任务的 Agent。请严格按以下 5 步执行，**未经用户明确确认禁止写入用户本机 `~/.orca/bots/`、修改 Bot 默认设置或写入全局 Skill 目录**。

## 1. 只读环境预检

先只读收集目标机器现状（不要修改任何文件）：

```bash
node -v        # 需 Node.js 24（使用内置 node:sqlite）
orca --version
orca bot list --json
orca agent installed
orca skills installed
```

查看 `squads/<队名>/squad.json`，仅列出声明 `orcaProfile` 的团队。所选队的技能来自该队 `skills` 和 `sharedSkills` 明确引用的根清单共享项，只安装其中标为 `orca: true` 的条目。源文件分别位于队内的 `skills/` 和仓库根的 `skills/`。跳过维护工具。源仓的 `SOUL.md` 仅含通用职责，直接复制会丢失流程和宿主规则。

## 2. 与用户对齐个性化选项

展示检查结果，并确认以下 4 项（给出合理默认推荐）：

1. **导入小队范围**：确认仅导入 **通用软件研发小队（6 Bot + 2 共享 Skill）**、仅导入 **Godot 4.x 游戏开发小队（6 Bot + 8 Skill）**，还是 **全部双小队（12 Bot + 8 Skill）**。
2. **各小队 Coordinator 称呼**：研发小队默认 `Tony桑`，Godot 小队默认 `Kojima桑`。均可按用户偏好替换为自定义名称（如 `Squad Lead`、`游戏制作人`）。
3. **各岗位运行引擎、默认模型与推理强度**：完全尊重用户本机已安装引擎（`orca agent installed`），不套用仓库作者的环境偏好。请与用户确认所选小队全部 Bot 各自要通过 `orca bot set` 显式固定的 `<agent>`、`<model>` 与 `<effort>`（防止 Home Chat 或共享群聊因缺 `options.model` 导致静默降级）。若主会话与专职 Bot 默认引擎不同，Coordinator 经 `preflight` 仍可直接在专职 Bot 目录按需启动匹配平台的对话。若用户显式选择按岗混编引擎，则按显式目标四项核验。
4. **已有同名 Bot 处理方式**：若 `orca bot list` 已存在同名或同职责 Bot，确认是“自动备份原 `SOUL.md` / `memory/engineering-principles.md` 后更新”还是“跳过该 Bot”。

## 3. 生成兼容预览，确认导入计划

如需生成预览，使用 Node 24，先将 `OUTPUT` 设为已有的仓外任务目录。只写新的预览目录，暂不安装。

```sh
node scripts/build.mjs "${OUTPUT:?}/orca-roles" --orca-preview
```

只预览一队时可追加 `--squad engineering` 或 `--squad godot`。从预览目录读取 `roles/<slug>/role.json`、完整的 `SOUL.md` 和已有的工程原则。只做预检时不运行这一步。

确认以下内容后再开始安装。
- 将安装到 `~/.agents/skills/` 的所选小队全局 Skills（研发小队：`squad-orchestration`、`knowledge-retrospective`。启用 Godot 小队时另含 `godot-squad-protocol`、`godot-game-design`、`godot-architecture`、`godot-gameplay`、`godot-ui-techart`、`godot-qa`）及按已安装引擎按需同步的软链目录（例如 `~/.claude/skills/`）。
- 将通过 `orca bot create --offer` 提议新建的 Bot 列表、将更新的既有 Bot 列表，以及导入后将为全部启用 Bot 执行的 `orca bot set` 默认模型与推理强度固定命令清单。
- **升级兼容性提示（`v1.3.x → v2.0.0`）**：若是从 v1.x 升级，明确说明 v2 将运行配置核验改为 Coordinator 单侧 `preflight` + 签收前复核，必须一次性全量更新 Coordinator、所选小队全部专职 Bot 与 `squad-orchestration`，避免新旧混用导致核验断链。
- **明确列出绝对不会触碰的范围**：绝不手工编辑 `bot.json`（仅在用户确认后通过原生 `orca bot set` 显式固定默认模型与推理强度），不触碰系统自动生成的 `AGENTS.md`/`CLAUDE.md`、已有账号/认证信息、已有 `MEMORY.md` 个人事实、仓库领域记忆、`memory/archive/` 与 `memory/journal/`。

用户明确同意后再进入第 4 步。

## 4. 安全执行导入 / 升级

1. **备份并记录范围**。在用户选定的仓外目录备份将修改的 `SOUL.md`、工程原则和自管技能文件。记录新增项、链接指向、经授权追加的记忆索引行，以及各 Bot 原有的引擎、模型和推理强度，未设置也要注明。不要复制私人记忆或凭据。每次操作前核对原状，完成后记录文件摘要或实际设置。
2. **安装所选小队的全局 Skills**。先核实每个目标的实际路径和管理方。看到 `.magpie-library` 标记、遇到 Magpie 或其他管理器、已有不同来源的同名文件或失效链接，保留原件并停止。需要交给管理器时使用它的原生导入，不能向其私有目录写文件。
   - 按同版清单的 `publicFiles` 逐文件复制已确认自管的 Orca Skill 到 `~/.agents/skills/`。升级 `squad-orchestration` 时一并安装 `scripts/vendor/smol-toml.cjs` 和同版 `scripts/runtime_inspect.mjs`，后者保留执行权限 `0755`。导入不授权自动执行其他技能脚本。
   - 仅当用户选择共享给 Claude 且对应路径空缺时，创建指向 `~/.agents/skills/<name>` 的软链（不复制物理副本。Antigravity 与新版 Codex 原生读取 `~/.agents/skills/`）。
   - 验证 `orca skills installed` 中每个已安装 Skill 均指向 `~/.agents/skills/` 单一物理来源、无重复物理副本冲突（注：若在 `~/.claude/skills/` 创建了指向 `~/.agents/skills/<name>` 的同源软链，`orca skills installed` 会在不同扫描目录来源下各列 1 条指向同一源目录的记录，属正常现象。只需排查是否存在两份独立物理目录副本）。
3. **创建缺失 Bot**：
   - 对用户本机尚未存在的角色，使用 Orca 原生命令逐个发卡创建：
     ```bash
     orca bot create --offer --name '<角色名>' --purpose '<预览中 role.json 的 purpose>' --agent '<用户选定引擎>'
     ```
   - 等用户在 Orca 卡片点击创建完成，再通过 `orca bot list --json` 确认新 Bot 目录位置。
4. **写入角色 `SOUL.md` 与 `memory/engineering-principles.md`**：
   - 从上述预览读取 `roles/<slug>/SOUL.md` 及可选的 `roles/<slug>/memory/engineering-principles.md`，确认差异后写入对应 Bot 目录（若用户自定义了 Coordinator 名称，仅替换首行 `# <名称>`）。
   - 如果用户为研发专职岗位指定了自有专业技术 Skill，在生成的 Bot 正文末尾按 `scripts/sync.mjs` 的 `renderSoul` 格式追加本地方法提示。Godot 专职岗位默认直接使用内置公开 `godot-*` Skill。
   - 仅在预览确有相应工程原则且已获记忆写入授权时，若该 Bot 的 `MEMORY.md` 尚未索引 `memory/engineering-principles.md`，可在不删除既有内容的前提下追加一行入口。**绝不直接删改已有 `MEMORY.md` 词条**（如需移除过时词条，只能经用户同意后使用 `orca bot memory forget`）。
5. **为全部启用 Bot 显式固定默认模型与推理强度（强制防降级）**：
   - 经用户确认后，对所选小队全部 Bot（新建与既有 Bot 均须核验补齐）逐一执行原生命令：
     ```bash
     orca bot set --bot '<名>' --agent '<agent>' --model '<model>' --effort '<effort>'
     ```
   - 重新读取实际设置。既有会话的运行配置还须由总控核验。

## 5. 导入后自检与回滚说明

执行以下验证并向用户汇报结果：

```bash
# 1. 验证 Node.js 版本（需 24）与已安装全局 Skills 可发现且无重复物理副本
# （注：同源软链在不同目录来源下各列一条属正常现象）
node -v
orca skills installed | grep -E '^(squad-orchestration|knowledge-retrospective|godot-(squad-protocol|game-design|architecture|gameplay|ui-techart|qa)) ' -A 2

# 2. 验证全部启用 Bot 均已显式固定默认模型与推理强度
orca bot list --json

# 3. 在本机 macOS 上验证多引擎只读配置检查器与 v2 单侧 preflight（若当前位于 Orca 会话内）
node ~/.agents/skills/squad-orchestration/scripts/runtime_inspect.mjs inspect
node ~/.agents/skills/squad-orchestration/scripts/runtime_inspect.mjs preflight --target-bot '<任一已导入专职Bot名>'
```

向用户交付源清单版本、已启用小队、核验结果、备份位置和未解决项。下次升级先比对上次记录，保留用户改动。

需要回滚时按相反顺序核对。仅对仍与本次写入值一致的自管项恢复备份或撤回新增文件、链接。只处理本次追加且未被改动的索引行，须有记忆写入授权。经授权后用 Orca 原生命令恢复原默认值。若无法恢复未设置状态、出现后来改动或需要撤销新建 Bot，保留现场并列出待处理项。不要直接改 `bot.json` 或删除 Bot。

## 已有维护者映射

`enabledSquads` 只限定同步目标。同步命令会先核对全仓定义，其他队的清单损坏时会在写入前停止。只需预览本队时，用上面的 `--orca-preview --squad <队名>`。

只对已经确认归自己管理的目标操作。初次使用可参考 `local.mapping.example.json`，其中的目录名只是示例。已有 `local.mapping.json` 时保留原件。核对所有岗位与 Bot 目录、技能来源和权限，删除选项应在新的映射副本内进行。只在明确授权后使用该副本。选择 `enabledSquads` 会同时限定技能和岗位，`skills` 可缩小技能范围。仅省略的路径键使用默认值。自定义方法名 `techSkill` 只追加到本地 Bot。映射及备份不随版本分发。

```sh
node scripts/sync.mjs diff
node scripts/sync.mjs export
node scripts/sync.mjs apply --dry-run
```

前两个命令只核对差异，跳过无法确认的路径。正常自管文件的差异可能含私人文字，请勿公开输出。旧镜像只能做只读排查，不能直接去掉镜像保护后运行。将外部管理的技能交还原管理者，确认独立的自管范围后再处理。遇到非空但来源不明的普通文件时人工核实，脚本无法凭正文识别所有管理器。

经授权才执行 `node scripts/sync.mjs apply`。使用独立映射副本时，所有命令都附上同一 `--mapping <文件>`。保持单一写入方。更新会先备份到 `.backups/` 下的新目录，`changes.json` 记录目标、原模式、备份相对路径和预期摘要。发生普通写入错误时，仅撤销内容和权限仍匹配的本次写入，保留之后的变化。强制终止后先查看记录，按上节逐项恢复，禁止把记录当成可执行的删除清单。
