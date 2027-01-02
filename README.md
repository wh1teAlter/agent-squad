# Agent Squad

Agent Squad 以同一份团队定义管理岗位职责、协作顺序、专业技能和验收条件。当前源码提供 Web Team、Godot 游戏开发小队和桌面研发小队。项目自行维护架构、开发指南、目录和工具要求。

支持 Markdown 的应用可以读取团队文档。原生委派、模型、工具权限和会话由客户端管理。无需额外安装 ACM、Magpie 或 Orca。独立复核须由未参与设计和实施的其他执行者完成。

## 单次使用

应用可读取源码时，入口为 [IMPORT.md](IMPORT.md)。仅支持附件时，用户可在新会话提供 Portable 包中的 `portable/IMPORT.md`、选定团队文档及其必要附件。单次使用无需安装。

> 任务示例　登录表单中的邮箱修正后，提交按钮仍不可用。Web Team 评估原因和验证步骤，另一名成员独立复核。范围限于方案。应用无法委派时，协调器提供可供独立复核的材料。

## 接入方式

下表列出当前源码生成的分发包。已发布的团队和场景以[发布页](https://github.com/wh1teAlter/agent-squad/releases)所选版本的文件为准。使用者先核对同版 `SHA256SUMS`。

| 使用场景 | 包名后缀 | 用途 |
|---|---|---|
| 单次使用 | `Portable.zip` | 提供可独立阅读的岗位和流程文档 |
| 跨项目使用 | `Personal.zip` | 在所选客户端安装个人岗位和团队入口，支持多队共存。见[个人安装](PERSONAL.md) |
| 单个项目 | `Web.zip`、`Godot.zip`、`Godot-Review.zip`、`Desktop.zip`、`Desktop-Review.zip` | 每个项目选择一个场景。见[项目安装](PROJECT.md) |
| 维护定义 | `Maintenance.zip` | 单独导入维护技能，或直接读取[维护说明](skills/agent-squad-maintenance/SKILL.md) |
| 持久 Bot | 同版本源码 | Web Team、Godot 和桌面小队均可按需[接入 Orca 固定 Bot](ORCA.md)。个人包不自动创建 Bot |

安装者依据同版包内的 `IMPORT.md` 预览差异和冲突，用户确认范围后才写入。升级时保留原包与安装记录。构建和解包不会更改客户端。

个人技能统一存放在 `~/.agent-squad/skills/`。客户端默认通过目录链接发现技能，也可由 [Magpie 分发](PERSONAL.md#可选用-magpie-分发团队技能)。macOS 下的 Chrome 自动化测试隔离规则 `chrome-testing` 可单独选择。默认安装团队不会写入全局规则。

## 协调器与任务范围

| 协调器 | 职责 | 主会话团队入口 |
|---|---|---|
| **Tony** | Web 研发总控 | `squad-web` |
| **Kojima** | Godot 游戏制作人 | `squad-godot` |
| **Ada** | 桌面研发总控 | `squad-desktop` |

个人包中的 Codex 具名协调器仅提供咨询。Antigravity 可将协调器选为主角色。Codex 项目包由主会话负责协调。原生调用名和旧路径的对应关系见[个人升级说明](PERSONAL.md#单岗与组队)。

- **单岗咨询**。用户指定一个岗位时，该岗位独立答复。举例而言，Tony 可以单独评估一项接口变更的风险。
- **极短任务**。协调器仅在符合[共用协作规则](COORDINATION.md)且获授权时直做和自测。多批次或中大型任务即使用户说“你来修”，也由协调器按岗位分工组织交付。
- **团队协作**。Web Team 处理前后端联动需求时，产品经理、架构师和实施人员先确定接口、范围及验收条件。游戏制作根据玩法、场景、资产和体验目标选岗。桌面应用按需选择运行时、图形、界面、AI 与自动化岗位，独立质量工程师负责复核。写入范围互不重叠时才可并行修改文件。
- **只读评审**。仅评方案时，参与者不创建或修改文件，不运行工程或测试。Godot 界面评审与桌面方案评审项目包始终只读。
- **验收**。协调器核对实际版本、变更和检查记录。独立复核者不得参与待审设计或实施。缺少执行权限时，可核对同一版本的已有记录，并注明未直接验证的事项。

## 可用能力与共享技能

五个场景都提供 `squad-orchestration` 和 `knowledge-retrospective`。前者用于分工、交接和验收，后者用于整理已经验证的经验。只有文档时交付步骤和验收标准，仅有一个执行者时如实标注自检。可委派时优先选择本队合格岗位。指定岗位缺失时报告缺口，不能把自检当作独立复核。

通用包只分发技能的 `publicFiles`。固定 Bot 的额外命令和检查器列在 `orcaFiles`，由对应的宿主入口选用。

## 跨客户端交接

原会话停止委派和写入，确认子任务与后台命令结束，交接当前目标、版本、变更、检查结果和未完成事项。接收方先核实工作区、版本和有效授权。登录状态和工具权限由各客户端自行管理，交接材料不含凭据。

## 维护团队

[维护技能](skills/agent-squad-maintenance/SKILL.md)用于管理团队、岗位、工作流及技能归属。个人扩展和 MCP 连接仍由原管理者负责。遇到重名、来源不明或本地修改时，维护者先保留原件并核对差异。

内置团队包括[Web Team](squads/web)、[Godot 游戏开发](squads/godot)和[桌面研发](squads/desktop)。新团队只需创建独立目录，构建器会自动发现。详见[贡献指南](CONTRIBUTING.md)。

```text
squads/<队名>/
├── squad.json              岗位、入口、权限上限和技能清单
├── roles/<岗位>/SOUL.md     职责、判断依据及交付要求
├── workflows/              分工、修订和验收
├── skills/                 团队专用方法及附件，可选
└── hosts/orca.md           仅在接入 Orca 时使用
```

不同团队可使用相同的本地岗位名。客户端标识在仓库内必须唯一。团队仅引用本队的方法和明确选用的共享技能。公开名称或目标内容冲突时，构建停止。

## 从源码构建

维护者使用 Node.js 24。目录和 ZIP 在仓库外生成，不会安装到客户端。`OUTPUT` 应是已存在的外部目录，子目录须尚不存在。

```sh
node scripts/check.mjs
node scripts/build.mjs "${OUTPUT:?}/my-team" --personal --squad web
node scripts/build.mjs "${OUTPUT:?}/portable" --portable
node scripts/build.mjs "${OUTPUT:?}/personal" --personal
node scripts/build.mjs "${OUTPUT:?}/web" web
node scripts/build.mjs "${OUTPUT:?}/godot" godot
node scripts/build.mjs "${OUTPUT:?}/godot-review" godot-review
node scripts/build.mjs "${OUTPUT:?}/desktop" desktop
node scripts/build.mjs "${OUTPUT:?}/desktop-review" desktop-review
```

`--squad` 指定队目录名，只读这一队和共用材料。省略它会读取全部团队并检查兼容性。构建项目包时，输出目录后填写所选场景 ID。使用系统 `zip` 和 `unzip` 的维护者可运行 `node scripts/package.mjs "${OUTPUT:?}/assets"` 生成全部 ZIP 及校验清单。版本迁移见[更新记录](CHANGELOG.md)。
