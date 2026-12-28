# 团队与岗位

以下路径相对 Agent Squad 源仓。先读清单中的同类记录，保留未知字段和其他人的改动。确认 `schemaVersion` 为 3。没有 `profiles` 或使用旧构建脚本时，先说明版本差异，不能直接套用新格式。

## 增加一岗

例如“让研发小队多一位只读文档审查员”。在 `roles` 数组加入一项，另建对应的 `roles/docs-reviewer/SOUL.md`。普通原生岗位不必新增 Orca 映射、记忆文件或手写 `role.json`。

```json
{
  "slug": "docs-reviewer",
  "squad": "engineering",
  "defaultName": "文档审查员",
  "kind": "specialist",
  "purpose": "对照实际接口和示例检查交付文档，报告可复现的偏差。",
  "path": "roles/docs-reviewer"
}
```

- `slug` 和最终原生名全仓唯一，小写英文数字用短横线分隔。默认名为 `squad-<slug>`。只有兼容已有名称时才声明 `nativeName`，保留 `squad-` 前缀。
- SOUL 写触发专业方法的情形、需要哪些证据、职责边界和何时向上反馈。正文整份复用，无指定标题。不要写账号、具体 Bot 操作、模型或派单时必须逐个列出的技能清单。
- 未声明 `mayEdit` 默认只读。需要实施的专岗在用户明确要求时设 `mayEdit: true`。仅 `delivery` 模式可生成编辑工具，是否真能写由宿主和当次授权决定。没有默认命令授权。若另有一段只应交付阶段读取的工作要求，声明 `implementation: true` 并写同目录 `implementation.md`。
- `profiles` 未设 `specialists` 时自动纳入该队全部专岗。显式名单只在用户要求纳入这一范围时改。不要把只做方案的团队顺手扩为实施团队。需要按条件派出新岗时再改对应工作流。
- `recommendedSkills` 是清单内已有技能的可选建议，不预加载正文。岗位的具体方法留在技能中。

## 新建或维护团队

在 `squads` 注册唯一 `id`、`name`、`coordinator`。在 `roles` 建立一名同队 `kind: "coordinator"` 的负责人和所需专岗。负责人不能申请编辑。为每位成员写一份职责，再在 `profiles` 注册面向用户的入口。

```json
{
  "id": "docs-review",
  "squad": "docs",
  "when": "文档小队评审交付材料",
  "mode": "plan",
  "workflow": "workflows/docs-review.md"
}
```

入口会加 `squad-` 前缀，`id` 最多 58 个字符。`when` 填用户明确召唤的场景。流程文件写本队的分工、先后、退修条件与验收依据。公共派发、停写、版本要求沿用 `COORDINATION.md`。不要改变已有默认入口。新团队默认独立运行，只有专门要求适配 Orca 时才追加 `orcaProfile`、`hosts/orca/<队ID>.md` 和该宿主的兼容校验，不操作生产 Bot。

撤岗时检查负责人、专岗名单、工作流、技能引用和示例映射。有人依赖时先给出迁移影响。保留其他团队还在用的资料，删除和撤回部署须在对应授权范围内进行。

## 验证

在源仓使用现有 Node 24 工具。`OUTPUT` 指向本任务的仓外临时目录，`PROFILE` 取清单里的实际 ID。目标子目录必须尚不存在。

```sh
node scripts/check.mjs
node scripts/build.mjs "${OUTPUT:?}/${PROFILE:?}" "$PROFILE"
node scripts/build.mjs "${OUTPUT:?}/personal" --personal
node scripts/build.mjs "${OUTPUT:?}/portable" --portable
```

先核对通用包的 `teams/<id>.md`、相对附件和实施授权。它没有客户端安装清单。原生包再核对 `bundle.json`、三端实际岗位名、名单与工具、完整职责及引用附件，检查旧队未被污染。个人包要检查入口名与旧技能是否冲突、共享目标是否保留所有使用者。若同名文件内容不同，先澄清职责或分配新的原生名称，不能覆盖或自动提升权限。涉及兼容时另用 `node scripts/build.mjs "${OUTPUT:?}/orca" --orca-preview` 对照。若无法运行命令，如实列为待测。客户端实际委派需独立取证，不能拿配置检查代替。
