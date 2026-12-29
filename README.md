# Agent Squad

**定义一次团队，在不同的 AI Agent 应用里使用。**

把“谁负责什么、什么时候查专业资料、谁来独立复核”写成一套团队定义。换项目或换客户端时，沿用同一套岗位和协作方法。当前应用负责调用模型、执行工具、管理权限和会话。

能读取 Markdown 的应用就可以从团队文档开始。支持原生多 Agent 的应用还可以让不同实例各自工作、回报和复核。**单独使用 Agent Squad 只需一个能读取团队资料的应用**，无需安装 ACM、Magpie 或 Orca。模型连接、权限和个人扩展由你选择的应用与工具管理。

## 先试一次

如果手头有本仓库的源码，把根目录的 [IMPORT.md](IMPORT.md) 和任务交给能读取仓库的应用。比如可以这样说。

> 读取 Agent Squad 的 IMPORT.md。请研发小队检查登录表单中邮箱修正后提交按钮仍不可用的问题。先给排查方案和验证步骤，再请另一岗独立复核。只做方案，不改工程。若当前应用无法独立委派，请给我可转交的复核材料。

如果应用只支持附件，使用 **Portable** 包。解压后打开 `portable/IMPORT.md`，把选中的团队文档和必要附件提供给新会话。只想试一次，无需安装。

## 选择适合你的接入方式

在 [Releases](https://github.com/wh1teAlter/agent-squad/releases) 查找同一版本的资产。只想用一队时，可以直接选对应的项目包，也可以在个人包中只启用这一队。

| 使用方式 | 选择 | 怎么做 |
|---|---|---|
| 任意可读 Markdown 的应用 | `Portable.zip` | 读取一队的文档。可按应用能力委派、分别交给独立会话，或只完成当前岗位的工作 |
| 在多个项目长期使用 | `Personal.zip` | 给 Codex、Claude Code、Antigravity 中选定的客户端安装个人岗位和团队入口。可同时保留两队。见[个人安装](PERSONAL.md) |
| 只为一个项目配置团队 | `Engineering.zip`、`Godot.zip` 或 `Godot-Review.zip` | 在该项目选择一队，保留原有规则。见[项目安装](PROJECT.md) |
| 调整团队或排查能力 | `Maintenance.zip` | 单独导入完整维护 Skill，或直接读取[维护说明](skills/agent-squad-maintenance/SKILL.md) |
| 长期 Bot、记忆和后台工作 | 同版本源码 | 选择 [Orca 适配](ORCA.md)，单独核对 Bot 和技能来源 |

表格展示的是文件名后缀。下载后先核对随版本提供的 `SHA256SUMS`。个人包和项目包都由你选择的 Agent 按包内 `IMPORT.md` 导入。预览变更与冲突、确认范围、安装、另开会话验收。保留原包和安装记录，以便升级和撤回。

**只需要 macOS 上的 Chrome / Chromium 自动化测试隔离规则？** 在含 `optionalRules` 的 Personal 包内，按 `personal/IMPORT.md` 单选 `chrome-testing`、客户端和账号即可，无须安装团队。默认安装团队不写全局规则。维护者也使用同版包内手册，它由源仓 [PERSONAL.md](PERSONAL.md) 生成。构建和解包不会修改客户端。

个人团队的技能统一安装在 `~/.agent-squad/skills/`。默认用目录链接让客户端发现它们。也可以[交给 Magpie 分发](PERSONAL.md#可选用-magpie-分发团队技能)，只给团队入口和核心方法设置直连。切换方式不用搬动技能正文。

## 团队怎么工作

**软件研发小队**有研发总控、产品经理、架构师、前端工程师、后端工程师和测试工程师。简单问题直接处理。跨岗位任务先确认接口、可改文件和验收条件。写入范围互不重叠时才并行实施。

> 请研发小队修复搜索结果被旧请求覆盖的问题。只允许修改搜索组件及对应测试，允许离线运行现有检查。完成后停写，请未参与实现的架构师和测试岗分别核对同一版本，报告实际结果和未测项。

**Godot 游戏开发小队**有游戏制作人、游戏策划、引擎架构师、玩法系统工程师、表现与界面工程师和游戏测试工程师。只要方案时不改工程。实施前先确定范围、负责人和验收条件。另有只读的界面评审项目包。

> 请游戏小队检查从设置页返回暂停菜单后手柄丢焦的问题，给出修复方案和验证步骤，再请另一岗独立复核。只做方案。

**单独请教一岗**时，在 Codex 点名原生岗位，或在 Antigravity 直接选择该角色。需要组队时，在主会话点名小队。从 v3.1.0 的三岗评审升级到六岗游戏队，请先按[个人升级说明](PERSONAL.md)核对授权和旧入口。

> 只请游戏策划 `squad-godot-game-designer` 判断这个升级机制对新手的影响。不组队，不改文件。

**确认交付**时看实际委派、作者回报、变更和检查结果。单会话可以按岗位方法自检，独立复核需要另一实例或独立审查者。工作流文字不授予权限。Claude Code 和 Antigravity 的预设专岗未开放通用终端，可由获准主会话或现有 CI 提供同版原始结果。缺回报或验收版本不符时，任务仍未完成。

## 换一个客户端继续

1. 让原端停派、停写，确认子任务和后台命令已结束。列出目标、版本、改动文件、原始校验结果、未测项和下一步。
2. 在新端打开同一份工作区和已选团队，交给它这份摘要及本次授权。先比对版本，有差异先停，再接续尚未完成的工作。

这里交接的是工作进度。登录、工具权限与会话由各自的应用管理。无需复制整段聊天或共享凭据。

## 添加团队、岗位和技能

可以让 Agent 读取 [agent-squad-maintenance](skills/agent-squad-maintenance/SKILL.md) 后直接提出需求。

- “给研发小队增加一位只读的无障碍审查员，核对键盘和读屏体验。只修改团队定义并生成预览。”
- “新建文档小队，由主编、事实核查员和编辑组成。只有编辑可在授权后改稿。”
- “我刚导入一项个人技能，检查相关岗位能否自己选中它并读到新版清单。”

个人扩展可用宿主自带的管理方式或 Magpie，项目特有的规则留在项目中。新增个人技能通常无需改动岗位。MCP 连接和授权仍由原管理者负责。每个目标只交给一个管理者，遇到重名、旧版或本地修改先保留并核对。

## 一支小队，一个目录

在 [squads/engineering](squads/engineering) 维护软件研发队，在 [squads/godot](squads/godot) 维护游戏队。要贡献新队，只需新增 `squads/<队名>/`。构建时自动发现，无需向根清单注册。见[共建指南与最小示例](CONTRIBUTING.md)。

```text
squads/<队名>/
├── squad.json              岗位、入口、权限上限和技能清单
├── roles/<岗位>/SOUL.md     这个岗位怎样判断和交付
├── workflows/              本队如何分工、退修和验收
├── skills/                 本队专用方法与附件，可选
└── hosts/orca.md           仅接入 Orca 时提供
```

两队都可以有名叫 `reviewer` 的岗位。新岗位的客户端名称默认带队名，已发布的岗位沿用原名。团队只能引用本队的方法，以及明确选择的共享技能。全量打包发现公开名称或目标内容冲突时会停止，不会覆盖其他队伍的文件。

## 从源码构建

维护者使用 Node.js 24。目录和 ZIP 在仓库外生成，不会安装到客户端。`OUTPUT` 应是已存在的外部目录，子目录须尚不存在。

```sh
node scripts/check.mjs
node scripts/build.mjs "${OUTPUT:?}/my-team" --personal --squad engineering
node scripts/build.mjs "${OUTPUT:?}/portable" --portable
node scripts/build.mjs "${OUTPUT:?}/personal" --personal
node scripts/build.mjs "${OUTPUT:?}/engineering" engineering
node scripts/build.mjs "${OUTPUT:?}/godot" godot
node scripts/build.mjs "${OUTPUT:?}/godot-review" godot-review
```

`--squad` 指定队目录名，只读这一队和共用材料。省略它会读取全部团队并检查兼容性。`engineering`、`godot` 和 `godot-review` 是场景 ID。使用系统 `zip` 和 `unzip` 的维护者可运行 `node scripts/package.mjs "${OUTPUT:?}/assets"` 生成全部 ZIP 及校验清单。版本迁移见[更新记录](CHANGELOG.md)。
