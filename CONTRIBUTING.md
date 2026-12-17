# 协作开发规范 (Contributing)

本项目采用 **Issue 驱动规划 + 分支开发 + Pull Request 审查合入** 的工作流，适用于人类开发者与 AI Agent 协同长期迭代。

## 1. 协作流程

1. **先立 Issue，再写代码**：所有重构、新系统、新内容或缺陷修复均从对应 Issue 出发，明确范围边界与验收标准。
2. **一 Issue 一分支**：从 `main` 切出独立分支，不直接向 `main` 推送变更：
   - `refactor/<issue>-<slug>`（架构拆解/重构）
   - `feat/<issue>-<slug>`（新玩法/新系统）
   - `fix/<issue>-<slug>`（缺陷与性能修复）
   - `art/<issue>-<slug>`（Blender 模型与材质管线）
3. **小步可验收提交**：不要将“纯架构重构”与“新玩法新增”混在同一个 PR 中。
4. **发起 Pull Request**：按 `.github/pull_request_template.md` 填写变更说明、关联 `Closes #<id>` 与自测证据，经 Owner 审查后合并进 `main`。

## 2. 合并前必过门禁

所有 PR 合并前必须在本地通过以下检查：

```bash
npm run typecheck
npm test
npm run build
```

涉及渲染、镜头、物理手感、音频或性能的 PR，请在 PR 描述或评论中附上关键帧率（F3 面板）与实机截图验证结果。

## 3. 二进制与资产管理规范

- **`public/models/*.glb`** 由 **Git LFS** 托管，仅在 Blender 建模/材质/LOD 实际变更时更新，避免无意义重烘导致 LFS 流量浪费。
- **`art/bakes/`**（原始 Cycles 高模与中间 PNG）与 **`acceptance/`**（本地自动化截图与录屏）均已写入 `.gitignore`，**严禁强制提交进 Git**；验收截图直接贴在对应 PR 评论中即可。
- 严禁将密钥、私有主机地址、账号或个人本机绝对路径写入源码、配置或日志。

## 4. 架构演进原则

- **数据（`data/`） / 模拟（`sim/`） / 表现（`view/`）单向解耦**：模拟层保持零 DOM/渲染依赖，确保核心规则可在 Node 中直接跑单测并支持持久化存档。
- **控制单文件体量**：新增玩法优先按领域系统（船只/巨兽、人物、战斗、世界、进度存档）落位，避免继续堆叠上帝类。
