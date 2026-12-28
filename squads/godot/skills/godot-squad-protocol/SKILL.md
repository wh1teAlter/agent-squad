---
name: godot-squad-protocol
description: 用于 Godot 团队协作，安排垂直切片、公共契约、分层验收和试玩。
---

# Godot 游戏制作流程

使用当前应用的原生协作方式。只评方案时，按同一版原稿独立复核，不要求工程运行、导出或试玩证据。获准实施后再按下列规则和[质量检查清单](references/godot-gates.md)验收。

## 1. 分工与边界

由游戏制作人协调。专岗不转派、不自审。下表给出职责上限，岗位配置、宿主权限、项目规则及本次授权都允许时才可写入。

| 岗位 | 核心职责 | 专属 Skill 槽位 | 读写边界 |
| --- | --- | --- | --- |
| 游戏制作人（总控） | 需求分类、垂直切片规划、黑板维护、方案整合、Owner 对齐、拆批冻结与试玩组织 | `godot-squad-protocol` | 只维护任务进度和交付记录，不替专业岗位定案，不改业务源码 |
| 游戏策划 | GDD、核心循环、玩法/状态/数值规则与三分类 Game AT | `godot-game-design` | 默认只读；仅在获批数据批改 `data/balance/**` |
| 引擎架构师 | 场景树组合拓扑、Resource/EventBus/碰撞层/存档契约、性能预算与独立 Cross Review | `godot-architecture` | 严格只读，不改业务实现；禁审自己参与实施或直接落地的契约 |
| 玩法系统工程师 | Batch 0 契约骨架与核心玩法/物理/AI/关卡逻辑组件及逻辑自测 | `godot-gameplay` | 仅改 `src/core/**`、`src/gameplay/**`、`scenes/entities/**`、`scenes/levels/**`；`project.godot` 仅限 Batch 0 |
| 表现与界面工程师 | Control UI/HUD/无障碍、GDShader/粒子/动画/打击感、占位优先资产接入与离屏自检 | `godot-ui-techart` | 仅改 `src/ui/**`、`src/shaders/**`、`scenes/ui/**`、`assets/**`；只读消费契约，禁碰玩法判定与 `project.godot` |
| 游戏测试工程师 | GUT/GdUnit4 基座、静态/导入/孤儿节点/千局数值模拟、macOS 离屏视觉审图与试玩清单 | `godot-qa` | 不改业务实现，仅写 `tests/**` 与验收证据目录；结束清理临时进程与 `override.cfg` |

## 2. 三档流程与垂直切片节奏

- **轻改/调参档**（数值表微调、UI 布局微调、单组件局部 Bug，不触碰 `project.godot` 与公共契约）：单批定向执行 → 对应层级自测 → 轻量 Cross Review。
- **标准功能/系统档**（新增系统、敌人、技能、关卡机制等）：确认需求及验收条件，约定接口与写入范围，实施、自检、停写后交独立审查。
- **垂直切片/里程碑档（Vertical Slice）**：分三段推进，杜绝先做美术后返工：
  1. **M0 灰盒骨架**：契约落盘 + 纯色块/基础几何体 + 核心输入与物理闭环；
  2. **M1 占位可玩循环**：完整核心循环 + 程序化占位资产 + 胜负/存档闭环 + 数值初测 → **Owner 首次 Playtest Gate（裁决玩法与手感）**；
  3. **M2 表现与打磨**：UI 多分辨率适配、Shader/粒子/音效/正式资产按 manifest 无损替换、导出冒烟 → **Owner 验收试玩**。

## 3. 契约前置与写集防冲突红线

1. **Batch 0（契约与骨架批）必须串行独占**：所有对 `project.godot`（Autoload、InputMap、物理碰撞层、渲染器设置）、`EventBus`、核心 `Resource` Schema 与空子场景占位的变更，集中由玩法系统工程师在 Batch 0 一次落盘；停写冻结并经引擎架构师 Cross Review `PASS` 后，才放行下游并行批。
2. **单 `.tscn` / `.tres` 唯一写入人**：任何批次内绝不允许两个执行者同时修改同一个 `.tscn`、`.tres` 或 `project.godot`；多关卡/多实体并行扩展时，使用独立工作树，隔离缓存和测试存档。无法隔离时串行执行。
3. **禁止在 Godot Editor GUI 打开期间执行 Git 合并/切分支**；所有 `.uid` 伴随文件必须随源码提交，严禁裸删改路径破坏 `uid://` 引用。

## 4. 任务目录扩展与交付检查

多阶段任务复用已有交接记录。有写入授权时按项目约定存放以下资料。
- `status.md` 必须记录精确 Godot 版本（如 `4.6+`，以本机实测版本为准）、渲染器（Forward+/Mobile/Compatibility）、语言（GDScript/C#）与已知基线；
- `batches/b<N>-<slug>/shots/` 存放本批多分辨率离屏视觉截帧；
- `debug/telemetry/` 存放数值 Bot 模拟统计与性能基线；
- `playtest/` 存放面向 Owner 的试玩清单、构建/运行命令与手感反馈记录。

每批交付须通过[Godot 质量门禁与防冲突细则](references/godot-gates.md)定义的 L1–L4 分层门禁（按风险触发）。无权限或环境不足时，说明未验证项及其影响。
