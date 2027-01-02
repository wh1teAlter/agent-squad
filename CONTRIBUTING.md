# 新增和维护团队

每个 `squads/<id>/` 目录维护一支小队。目录名为团队 ID。团队专属变更限于该团队目录。无需改根清单、构建脚本、客户端配置或其他小队。发布包由同一套脚本生成。

项目的架构和开发指南留在项目里。内置团队遵循[岗位文案规范](skills/agent-squad-maintenance/references/definitions.md#岗位文案规范)。新增或调整公共约定时，按[通用性检查](skills/agent-squad-maintenance/references/capabilities.md)复核。

## 最小示例

创建 `squads/docs/squad.json`，定义一支只读的文档评审队。主编组织评审，编辑给出建议，核查员独立复核。

```json
{
  "name": "文档小队",
  "coordinator": "lead",
  "roles": [
    { "slug": "lead", "kind": "coordinator", "defaultName": "主编", "purpose": "确定读者、范围和验收标准。" },
    { "slug": "editor", "kind": "specialist", "defaultName": "编辑", "purpose": "从读者视角评估步骤是否完整。" },
    { "slug": "reviewer", "kind": "specialist", "defaultName": "核查员", "purpose": "对照原始材料独立核查编辑建议。" }
  ],
  "profiles": [
    { "id": "docs-review", "when": "文档小队评审使用说明", "mode": "plan", "workflow": "workflows/review.md" }
  ]
}
```

在 `squads/docs/` 下补齐以下文件。每个岗位按“职责、判断、边界、交付”描述，保留与其他岗位不同的判断依据。

`roles/lead/SOUL.md`

```md
- **职责** 主编明确目标读者和需要完成的操作，确定本次评审范围。
- **判断** 主编根据读者已有知识和使用条件，区分阻碍操作的问题和可选的文字改进。
- **边界** 主编不代写独立核查结论。原始依据不足时，主编指出需要补充的资料。
- **交付** 主编汇总已核实的问题、建议修改的顺序及仍需作者确认的事项。
```

`roles/editor/SOUL.md` 使用[文档编辑示例](skills/agent-squad-maintenance/references/definitions.md#正文格式)。

`roles/reviewer/SOUL.md`

```md
- **职责** 核查员独立核对编辑建议是否符合原始材料。
- **判断** 核查员将修改前后的步骤与产品依据逐项比较，检查建议是否引入未说明的前提。
- **边界** 核查员只读复核，不审查本人提出的建议。原稿版本不符时暂停复核。
- **交付** 核查员给出原文位置、支持或反驳建议的依据及未能核实的内容。
```

`workflows/review.md`

```md
主编将原稿交给编辑，再将同版原稿和编辑建议交给核查员。发现事实错误时，编辑修订建议，核查员复核修订版。主编汇总已核实的问题和未决事项。
```

此时可以直接让能读仓库的应用“读取 IMPORT.md，请文档小队评审这份使用说明，给出修改建议并独立复核”。只提供文档时，使用下面的 Portable 预览。

## 先单独预览，再检查共存

在仓库根目录使用 Node.js 24。`OUTPUT` 指向已有的仓外工作目录，输出子目录必须尚不存在。命令不会向客户端安装文件。

```sh
node scripts/build.mjs "${OUTPUT:?}/docs-portable" --portable --squad docs
node scripts/build.mjs "${OUTPUT:?}/docs-personal" --personal --squad docs
node scripts/build.mjs "${OUTPUT:?}/docs-project" docs-review --squad docs
node scripts/check.mjs
node scripts/build.mjs "${OUTPUT:?}/all-personal" --personal
```

前三条只加载 `docs` 和共用材料。检查 `teams/docs-review.md` 以及两个原生预览的 `bundle.json`，确认只有本队岗位、预期附件与权限。最后两条检查全仓，并核对原有小队的目标文件和摘要没有意外变化。提交评审时附上可复现的自然语言请求、预期交付和已做的检查。只生成预览时，请标明尚未在客户端实测。

## 怎样保持隔离

- **岗位**。`slug` 在队内唯一。新岗位默认生成 `squad-<队名>-<slug>`。文件和已公开的岗位标识用 `nativeName` 保留。协调器可选填 `callName` 作为 Codex 个人包与 Antigravity 的调用名，不改文件路径和 Orca 映射。客户端岗位名、场景 ID 和公开技能名各自需要全仓唯一。已接入 Orca 的队伍还要保持旧映射键 `slug` 互不冲突。
- **入口**。名称使用小写英文、数字和单连字符。场景 ID 最长 58 个字符，建议带队名前缀。`personal`、`portable`、`maintenance`、`agent-squad-maintenance` 留给发布包。`specialists` 省略时选本队所有专岗，也可列出本队的部分岗位。不同场景共用同一安装目标时，内容必须一致。
- **权限**。`plan` 只读。`delivery` 委派实施时，只有标明 `mayEdit: true` 的专岗可以申请修改明确授权的文件。额外实施职责写在本岗 `implementation.md`，同时声明 `implementation: true`。协调器直做仅限共用规则允许且获授权的极短任务。
- `personal: false` 只从个人包排除该场景，项目包和通用文档仍保留。一个队的不同场景若要复用同名岗位且权限不同，须明确选择个人场景，不能按生成顺序覆盖。
- **方法**。专用技能与附件放在队内 `skills/<名称>/`，在本队 `skills` 列出 `name` 和 `publicFiles`，需要随场景分发的加入 `coreSkills`。使用相对链接。不得引用其他小队的文件或建立软链。可参考 [Godot 清单](squads/godot/squad.json)。
- **共享**。所有队使用根目录的 [COORDINATION.md](COORDINATION.md)。只有本队 `sharedSkills` 明确选择的根级共享技能才可引用。仅在需要 Orca 时添加 `orcaProfile` 和本队的 `hosts/orca.md`。通用包只取 `publicFiles`。固定 Bot 另用 `orcaFiles`，适配说明从 `references/orca.md` 进入。通用正文不得链接宿主附件。修改共享规则、适配器或既有公共名称时，请单独说明受影响的团队及回退办法。

岗位、实施补充、流程、共用规则和宿主说明会嵌入不同位置，不能在这些正文中引用本地文件链接。可用网页链接或文内锚点。将必需资料移入完整的技能目录，保持 `SKILL.md` 和附件之间的相对路径。提交技能脚本时写清用途、所需权限和风险。安装时核对包内文件，执行须另行授权。

同队的个人场景会共用 Antigravity 主角色文件。如果两个场景只有触发词不同，主角色正文也会不同，整合个人包会报告冲突。现阶段建议把同队同权限的请求合并为一个清晰的入口。不得覆盖已有目标或放宽工具权限。

## 从 3.0.0 的自定义源码迁移

1. 保留旧源码和预览。在新队目录的 `squad.json` 中写入原队信息，去掉 `id`，把同队 `roles`、`profiles`、专用 `skills` 放进来。移除由目录决定的 `squad`、`squads`、`scope` 和 `path`。用 `sharedSkills` 按名称选用共享项。保留已安装的 `nativeName`，旧清单未写明时填原来的 `squad-<slug>`。
2. 将本队的岗位、工作流和专用技能目录移到队内，`workflow` 仍写 `workflows/<名称>.md`。如有 Orca 补充，将旧 `hosts/orca/<队名>.md` 移到本队 `hosts/orca.md`。旧 Bot、私人映射和本地备份留在原处。
3. 用同版脚本和维护技能重建预览并比较安装清单。核对权限、正文和附件后再决定是否升级。不得提交生成包、安装记录、账号、私人映射或真实业务资料。
