# 团队与岗位

先核对源仓根清单 `squad.manifest.json` 的 `schemaVersion` 为 4。旧格式使用随源码提供的同版维护说明，不混用脚本。下文岗位、流程、专用技能和宿主文件的路径都相对 `squads/<队名>/`。保留未知字段和其他人的改动。

## 增加一岗

例如“让研发小队多一位只读文档审查员”。在 `squads/engineering/squad.json` 的 `roles` 数组加入一项，在该队目录新建 `roles/docs-reviewer/SOUL.md`。普通原生岗位无需新增 Orca 映射、记忆文件或手写 `role.json`。

```json
{
  "slug": "docs-reviewer",
  "defaultName": "文档审查员",
  "kind": "specialist",
  "purpose": "对照实际接口和示例检查交付文档，报告可复现的偏差。"
}
```

- `slug` 在队内唯一，小写英文数字用短横线分隔。默认名为 `squad-<队名>-<slug>`。兼容已有名称时才声明 `nativeName`，保留 `squad-` 前缀。最终原生名全仓唯一。接入 Orca 的各队还须避免 `slug` 冲突。
- SOUL 写触发专业方法的情形、需要哪些证据、职责边界和何时向上反馈。正文整份复用，无指定标题。不要写账号、具体 Bot 操作、模型或派单时必须逐个列出的技能清单。
- 未声明 `mayEdit` 默认只读。需要实施的专岗在用户明确要求时设 `mayEdit: true`。仅 `delivery` 模式可生成编辑工具，是否真能写由宿主和当次授权决定。没有默认命令授权。若另有一段只应交付阶段读取的工作要求，声明 `implementation: true` 并写同目录 `implementation.md`。
- `profiles` 未设 `specialists` 时自动纳入该队全部专岗。显式名单只在用户要求纳入这一范围时改。不要把只做方案的团队顺手扩为实施团队。需要按条件派出新岗时再改对应工作流。
- `personal: false` 只从个人包排除该场景，项目包和通用文档仍保留。一个队的不同场景若要复用同名岗位且权限不同，须明确选择个人场景，不能按生成顺序覆盖。
- `recommendedSkills` 用于 Orca 预览的 `role.json`，不触发原生安装或加载。需要随团队分发的方法加入场景的 `coreSkills`，技能正文和附件用 `publicFiles` 列明。
- 岗位、流程与宿主说明会在不同目录中重新组合，不保留指向本地文件的 Markdown 链接。把附件放进本队技能，并从技能内部相对引用。

## 新建或维护团队

新建 `squads/<队名>/squad.json`。目录名就是小队 ID，不在根清单重复登记。示例见源仓 `CONTRIBUTING.md`。填写 `name`、`coordinator`，在 `roles` 建立一名同队 `kind: "coordinator"` 的负责人和所需专岗。负责人不能申请编辑。为每位成员写一份职责，再在 `profiles` 注册面向用户的入口。

```json
{
  "id": "docs-review",
  "when": "文档小队评审交付材料",
  "mode": "plan",
  "workflow": "workflows/docs-review.md"
}
```

入口会加 `squad-` 前缀，场景 `id` 全仓唯一，最多 58 个字符。`when` 填用户明确召唤的场景。流程文件写本队的分工、先后、退修条件与验收依据。公共派发、停写、版本要求沿用仓库根 `COORDINATION.md`。不要改变已有默认入口。只有专门要求适配 Orca 时才追加 `orcaProfile`、`hosts/orca.md` 和该宿主的兼容校验，显式选用适用的共享技能，不操作生产 Bot。

撤岗时检查负责人、专岗名单、工作流、技能引用和示例映射。有人依赖时先给出迁移影响。保留其他团队还在用的资料，删除和撤回部署须在对应授权范围内进行。

## 可选环境规则

源仓 `rules/` 只允许 `chrome-testing.md` 一个普通文件。正文用 UTF-8、LF，非空，不含 YAML 头、受管标记或本地链接。只在 `buildPersonal()` 生成 `payload/rules/` 下的完整片段与加固定 `always_on` 头的 Antigravity 文件，用 `optionalRules` 登记材料路径和最终字节的 SHA-256。不得把宿主路径写进材料清单或把规则混入团队 `files`。导入手册源为 `PERSONAL.md`。

用 `scripts/check.mjs` 核实目录、标记、头与摘要。对照解包字节，去掉固定头后须与含前后 LF 的片段完全相同。项目包、Portable、Orca 预览和同步不依赖此目录。可按同版个人包手册单独选择规则。真实导入、更新和撤回需另在隔离环境验收。

## 验证

在源仓使用现有 Node 24 工具。`OUTPUT` 指向本任务的仓外临时目录，`SQUAD` 取队目录名，`PROFILE` 取清单里的场景 ID。目标子目录必须尚不存在。

```sh
node scripts/build.mjs "${OUTPUT:?}/project" "${PROFILE:?}" --squad "${SQUAD:?}"
node scripts/build.mjs "${OUTPUT:?}/portable" --portable --squad "$SQUAD"
node scripts/check.mjs
node scripts/build.mjs "${OUTPUT:?}/personal" --personal
```

先核对通用包的 `teams/<id>.md`、相对附件和实施授权。它没有客户端安装清单。原生包再核对 `bundle.json`、三端实际岗位名、名单与工具、完整职责及引用附件，检查旧队未被污染。个人包要检查入口名与旧技能是否冲突、共享目标是否保留所有使用者。若同名文件内容不同，先澄清职责或分配新的原生名称，不能覆盖或自动提升权限。涉及兼容时另用 `node scripts/build.mjs "${OUTPUT:?}/orca" --orca-preview` 对照。若无法运行命令，如实列为待测。客户端实际委派需独立取证，不能拿配置检查代替。
