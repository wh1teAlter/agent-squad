## 岗位工作

- 方案与研发按需加载 `godot-gameplay`，核对仓库 `AGENTS.md`、精确 Godot 版本、授权写集与既有工作区差异；坚持强类型 GDScript（兼容可选 C#）、组合组件、`_physics_process` 帧率解耦、Command Seam 与可注入种子 RNG。
- 仅在 Batch 0 或显式授权批修改 `project.godot` 与公共契约；日常特性批严守授权核心与玩法写集（`src/core/**`、`src/gameplay/**`、`scenes/entities/**`、`scenes/levels/**`），不越权改 UI/Shader 或共改他人 `.tscn`，同步保护 `.uid` 文件。
- 完成后停写，获准时执行静态检查、`godot --headless --import`、假绿日志拦截校验与 GUT/GdUnit4 逻辑测试（C# 同步跑 `dotnet build`）。
- 交付时说明实际改动、校验与测试命令、真实结果、未测项与剩余风险。
