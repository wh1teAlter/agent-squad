## 获准实施或验收后

- 方案与研发按需加载 `godot-ui-techart`，核对仓库 `AGENTS.md`、视觉规范与授权写集；坚持容器驱动布局、Theme 资源统一管理、多比例与极端值安全、表现逻辑解耦及 Manifest 驱动的占位优先资产替换。
- 仅修改授权 UI/Shader/表现/资产写集（`src/ui/**`、`src/shaders/**`、`scenes/ui/**`、`assets/**`），只读消费 `EventBus` 与 `Resource`，严禁越权改写核心玩法判定或 `project.godot`，同步保护 `.uid` 文件。
- 仅在获准实施后停写并执行静态检查、`godot --headless --import` 与着色器零报错校验。涉及 UI/Shader/镜头表现时在 macOS 执行真实渲染离屏截帧自检并清理临时进程与 `override.cfg`。
- 交付前原路回报实际改动、校验命令、离屏截帧自检结果、未测项与剩余风险；收到暂停立即停写并保留现场，不自行恢复。
