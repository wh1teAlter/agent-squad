# 在 Orca 导入和升级固定 Bot

本手册只用于用户主动选择的 Orca 固定 Bot。其他应用请先读[通用接入指南](IMPORT.md)。

`node scripts/sync.mjs export` 与 `export --dry-run` 均只输出候选差异，返回 1 表示有差异或缺件。先审核再选择性合并到对应源文件，不直接覆盖 Bot 配置。`apply` 和它的预演都会先检查整批目标。旧 `mirrorTargets` 只允许用 `diff` 查看，存在镜像配置时停止本次操作。不得自行改动用户映射。

本文件面向执行导入或升级任务的 Agent。安装者依次完成以下五步。**未经用户明确确认禁止写入用户本机 `~/.orca/bots/`、修改 Bot 默认设置或写入全局 Skill 目录**。

## 1. 只读环境预检

安装者以只读方式核对本机环境。

```bash
node -v        # 需 Node.js 24（使用内置 node:sqlite）
orca --version
orca bot list --json
orca agent installed
orca skills installed
```

查看 `squads/<队名>/squad.json`，仅列出声明 `orcaProfile` 的团队。所选队的技能来自该队 `skills` 和 `sharedSkills` 明确引用的根清单共享项，只安装其中标为 `orca: true` 的条目。源文件分别位于队内的 `skills/` 和仓库根的 `skills/`。跳过维护工具。源仓的 `SOUL.md` 仅含通用职责，直接复制会丢失流程和宿主规则。

## 2. 确认用户选择的配置

展示检查结果，并确认以下 4 项（给出合理默认推荐）：

1. **导入小队范围**。用户可选择 Web Team、Godot 游戏开发小队和桌面研发小队中的一支或多支。每队 6 岗，三队共 18 岗。Web Team 与桌面小队复用 2 项共享技能，Godot 另有 6 项专用技能。已有映射只同步选定的岗位。
2. **协调器称呼**。Web Team、Godot 和桌面小队的默认称呼依次为 `Tony桑`、`Kojima桑` 和 `Ada`。本机已有自定义名称时保留原名。
3. **各岗位运行设置**。核对引擎、模型、推理强度和“Use worker agents”（`codeWork`）。保留原设置，仅按用户指定范围调整。总控建议用 `workers`，由生成的 `SOUL.md` 覆写默认路由。专岗建议用 `self`，按职责亲自处理获准工作。只读岗位不因此获得写入权限。
4. **已有同名 Bot 处理方式**：若 `orca bot list` 已存在同名或同职责 Bot，确认是“自动备份原 `SOUL.md` / `memory/engineering-principles.md` 后更新”还是“跳过该 Bot”。

Web Team 沿用原有六个岗位的映射键和 Bot 目录。若旧映射在 `enabledSquads` 中指定了 `engineering`，安装者在副本中将该项改为 `web`，保留其他选择并核对同步差异。按岗位自动选队的映射无需修改。

每个岗位的映射只接受 `dir`、`name`、`techSkill`、`localNote`、`managePrinciples`、`botSkills`。同步前会检查所有已填写的岗位。旧映射若含其他自定义字段，保留原件，在副本中确认用途后再迁移。

个别岗位可以在本机映射的 `roles.<slug>` 内设置单行 `localNote`，渲染时追加到该 Bot 的职责末尾，反向比对时剥离未修改的补充。对本机自行维护的工程原则设置 `managePrinciples: false`，同步将跳过该岗的 `memory/engineering-principles.md`。这两项仅用于本地 Orca 适配，不写入个人包。映射中不得放凭据。

通用技能的 `publicFiles` 可在各环境使用。固定 Bot 还需要 `orcaFiles` 中的 `references/orca.md`、运行配置说明、检查器及其依赖。总控按本岗 `SOUL.md` 进入适配说明，普通客户端不加载这些文件。建议给每个所选总控显式设置 `"botSkills": ["squad-orchestration"]`。只要指定了接收岗位，这项技能仅从同一份源码部署到这些 Bot 的 `skills/`，不再写共享目录。不能同时配置该技能的路径覆写或批量软链。先核对并备份旧入口，已有软链和共享副本不会被自动删除。

兼容旧映射时，若无人显式接收这项技能，共享目录、覆写和镜像只取通用文件。未填写 `botSkills` 且推荐该技能的已选总控会额外获得一份包含适配附件的本地副本。显式空数组不会自动补装。若已经采用按岗安装，须逐个列全接收岗位。同步预演中核对每个总控的本地副本，缺失时先补齐再派发。单独安装通用技能不会写入 Bot。

## 3. 生成兼容预览，确认导入计划

如需生成预览，使用 Node 24，先将 `OUTPUT` 设为已有的仓外任务目录。只写新的预览目录，暂不安装。

```sh
node scripts/build.mjs "${OUTPUT:?}/orca-roles" --orca-preview
```

只预览一队时可追加 `--squad web`、`--squad godot` 或 `--squad desktop`。从预览目录读取 `roles/<slug>/role.json`、完整的 `SOUL.md` 和已有的工程原则。只做预检时不运行这一步。

### 为既有安装增选桌面小队

桌面固定 Bot 复用 `desktop` 场景，协调器为 Ada，另有运行时、图形、桌面 UI、AI 与自动化、独立质量五个专岗。仅咨询或评审时全员只读。独立质量工程师始终只读。固定 Bot 的职责不改变宿主权限，`desktop-review` 仍是独立的只读项目与文档入口。

安装者按 `squads/desktop/squad.json` 的 `slug` 选择示例映射中的六项，保留原队设置。用户接受创建卡片后，安装者核对实际名称、Bot 身份和目录，再填入本机映射。`desktop-lead` 等示例目录不能直接用于同步。若已有 `enabledSquads`，须在保留原选择的基础上加入 `desktop`。使用按岗安装时，协调器 `lead` 可接收 `squad-orchestration`，保留其他使用者和已有的共享技能来源。桌面小队不依赖新的专用技能或 MCP。

确认以下内容后再开始安装。
- 按本机映射列出各技能的接收岗位、共享目标及已有链接。使用 Magpie 分发个人团队时，先把仍依赖共享路径的 Bot 切换为按岗安装，再按[个人安装手册](PERSONAL.md#可选用-magpie-分发团队技能)迁移客户端。
- 分开列出待创建的 Bot、要更新的岗位说明、需要保留的私人内容，以及用户另行要求变更的运行设置。
- **升级兼容性提示（`v1.3.x → v2.0.0`）**：若是从 v1.x 升级，明确说明 v2 将运行配置核验改为 Coordinator 单侧 `preflight` + 签收前复核，必须一次性全量更新 Coordinator、所选小队全部专职 Bot 与 `squad-orchestration`，避免新旧混用导致核验断链。
- **明确列出绝对不会触碰的范围**：绝不手工编辑 `bot.json`（仅在用户确认后通过原生 `orca bot set` 调整获准的设置），不触碰系统自动生成的 `AGENTS.md`/`CLAUDE.md`、已有账号/认证信息、已有 `MEMORY.md` 个人事实、仓库领域记忆、`memory/archive/` 与 `memory/journal/`。

用户明确同意后再进入第 4 步。

## 4. 安全执行导入 / 升级

1. **备份并记录范围**。在用户选定的仓外目录备份将修改的 `SOUL.md`、工程原则和自管技能文件。记录新增项、链接指向、经授权追加的记忆索引行，以及各 Bot 原有的引擎、模型、推理强度及 `codeWork` 原值与生效值，未设置也要注明。不得复制私人记忆或凭据。每次操作前核对原状，完成后记录文件摘要或实际设置。
2. **按实际归属安装技能**。逐项核实目录和维护者。只处理本次获准的自管目标。遇到管理器标记、来源不明或链接失效时先核实，不写其他管理器的私有目录。
   - **岗位专用**。在本机映射中为每个接收岗位合并 `botSkills`，保留已有项。例如游戏 QA 同时需要游戏协作协议、测试方法和原有固定 Bot 协议时，使用 `["squad-orchestration", "godot-squad-protocol", "godot-qa"]`。按实际接收者列全，不能只写一个岗。先在隔离副本预览。按 `publicFiles` 和 `orcaFiles` 逐文件核对，保留 `scripts/runtime_inspect.mjs` 的执行权限和同版 `scripts/vendor/smol-toml.cjs`。迁移旧入口时核实链接原指向，备份后仅移开已确认的链接本身。
   - **共享**。只有未指定接收岗位的自管技能才使用共享目标。只按同版 `publicFiles` 逐文件核对。旧共享目录若有专用附件，核实使用者、备份并完成按岗迁移后，才按授权撤回旧附件。
   - 仅对仍由用户自管的共享技能，在用户选定 Claude 且对应位置空缺时创建同源链接。
   - 核对全局入口及每个接收岗位的实际文件。按岗生成的副本应与同版源码一致，不能依赖个人客户端的分发路径。
3. **创建缺失 Bot**：
   - 对用户本机尚未存在的角色，使用 Orca 原生命令逐个发卡创建：
     ```bash
     orca bot create --offer --name '<角色名>' --purpose '<预览中 role.json 的 purpose>' --agent '<用户选定引擎>'
     ```
   - 等用户在 Orca 卡片点击创建完成，再通过 `orca bot list --json` 确认新 Bot 目录位置。
4. **写入角色 `SOUL.md` 与 `memory/engineering-principles.md`**：
   - 从上述预览读取 `roles/<slug>/SOUL.md` 及可选的 `roles/<slug>/memory/engineering-principles.md`，核对差异。预览名册使用队内默认名，实际同步按映射生成标题和总控内联的专岗名册。自定义名称须与本机名册逐一对应。
   - 先按实际映射渲染并核对 `localNote`。对 `managePrinciples: false` 的岗位保留原工程原则，跳过该文件的写入。
   - 如果用户为研发专职岗位指定了自有专业技术 Skill，在生成的 Bot 正文末尾按 `scripts/sync.mjs` 的 `renderSoul` 格式追加本地方法提示。Godot 专职岗位默认直接使用内置公开 `godot-*` Skill。
   - 仅在预览确有相应工程原则且已获记忆写入授权时，若该 Bot 的 `MEMORY.md` 尚未索引 `memory/engineering-principles.md`，可在不删除既有内容的前提下追加一行入口。**绝不直接删改已有 `MEMORY.md` 词条**（如需移除过时词条，只能经用户同意后使用 `orca bot memory forget`）。
5. **逐岗核对运行设置**
   - 只升级技能或岗位说明时，保持已有默认值。仅对用户明确要设置的 Bot 执行原生命令：
     ```bash
     orca bot set --bot '<名>' --agent '<agent>' --model '<model>' --effort '<effort>'
     ```
   - 文件同步不改 `codeWork`。`orca bot list` 只核对身份，另查 Orca 设置或只读核对活跃 Profile 的 `bots[].codeWork` 和 `settings.botCodeWork`。岗位优先，未设置则继承全局，两者均未设置时本版默认 `workers`。获准后逐岗执行 `orca bot set --bot '<名称>' --code-work self` 或 `--code-work workers`，不使用 `--all-bots`。若 CLI 提示当前会话无权设置，先核实是否已生效。已获授权时可在「设置 → 机器人 → 对应 Bot → 使用工作者智能体」逐岗操作，开启为 `workers`，关闭为 `self`，不要切换全局开关。
   - 重新读取实际设置。既有会话的运行配置还须由总控核验。新对话用隔离任务验证总控按名派发、专岗按授权直接操作且不转派。确认事项包含执行者和必要的例外理由。

## 5. 导入后自检与回滚说明

执行以下验证并向用户汇报结果：

```bash
# 1. 核对 Node.js 24 和全局入口。按岗安装时另查 Bot 目录，不能用全局列表判断缺失。
node -v
orca skills installed | grep -E '^(squad-orchestration|knowledge-retrospective|godot-(squad-protocol|game-design|architecture|gameplay|ui-techart|qa)) ' -A 2

# 2. 核对 Bot 名册，并检查本次明确要求调整的设置
orca bot list --json

# 3. 在本机 macOS 上验证多引擎只读配置检查器与 v2 单侧 preflight（若当前位于 Orca 会话内）
# ORCA_SKILL_DIR 指向已核实的实际协议目录，例如总控 Bot 的 skills/squad-orchestration。
node "${ORCA_SKILL_DIR:?}/scripts/runtime_inspect.mjs" inspect
node "${ORCA_SKILL_DIR:?}/scripts/runtime_inspect.mjs" preflight --target-bot '<任一已导入专职Bot名>'
```

向用户交付源清单版本、已启用小队、核验结果、备份位置和未解决项。下次升级先比对上次记录，保留用户改动。

需要回滚时按相反顺序核对。仅对仍与本次写入值一致的自管项恢复备份或撤回新增文件、链接。只处理本次追加且未被改动的索引行，须有记忆写入授权。经授权后用 Orca 原生命令恢复原默认值。原先继承的岗位用 `orca bot set --bot '<名称>' --code-work default` 恢复继承，或在对应 Bot 的设置中重置该开关为默认值。若无法恢复未设置状态、出现后来改动或需要撤销新建 Bot，保留现场并列出待处理项。不得直接改 `bot.json` 或删除 Bot。

## 已有维护者映射

`enabledSquads` 只限定同步目标。同步命令会先核对全仓定义，其他队的清单损坏时会在写入前停止。只需预览本队时，用上面的 `--orca-preview --squad <队名>`。

只对已经确认归自己管理的目标操作。初次使用可参考 `local.mapping.example.json`，其中的目录名只是示例。已有 `local.mapping.json` 时保留原件。核对所有岗位与 Bot 目录、技能来源和权限，删除选项应在新的映射副本内进行。只在明确授权后使用该副本。选择 `enabledSquads` 会同时限定技能和岗位，`skills` 可缩小技能范围。仅省略的路径键使用默认值。自定义方法名 `techSkill` 只追加到本地 Bot。映射及备份不随版本分发。

```sh
node scripts/sync.mjs diff
node scripts/sync.mjs export
node scripts/sync.mjs apply --dry-run
```

前两个命令只核对差异，跳过无法确认的路径。正常自管文件的差异可能含私人文字，请勿公开输出。旧镜像只能做只读排查，不能直接去掉镜像保护后运行。将外部管理的技能交还原管理者，确认独立的自管范围后再处理。遇到非空但来源不明的普通文件时人工核实，脚本无法仅根据正文识别所有管理器。

经授权才执行 `node scripts/sync.mjs apply`。使用独立映射副本时，所有命令都附上同一 `--mapping <文件>`。保持单一写入方。更新会先备份到 `.backups/` 下的新目录，`changes.json` 记录目标、原模式、备份相对路径和预期摘要。发生普通写入错误时，仅撤销内容和权限仍匹配的本次写入，保留之后的变化。强制终止后先查看记录，按上节逐项恢复，禁止把记录当成可执行的删除清单。
