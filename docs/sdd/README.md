# Glaux SDD 索引

> SDD（Specification-Driven Development）用于在实现前冻结范围、契约、状态机与验收标准。实现计划和代码必须以状态为 `ready` 的 SDD 为输入。

## 生命周期

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> ready: 边界、契约、验收完整且无开放问题
    ready --> implemented: 实现完成并通过开发侧验证
    implemented --> accepted: 验收标准全部通过
    ready --> draft: 范围或契约发生实质变化
    implemented --> draft: 实现暴露出规范缺口
```

| 状态 | 含义 | 进入条件 |
| --- | --- | --- |
| `draft` | 规范编写中 | 仍有未决边界、契约或验收项 |
| `ready` | 可进入实现规划 | 范围、输入输出、状态机、错误处理与验收完整，开放问题为零 |
| `implemented` | 已按规范实现 | 实现完成并通过自动化与人工开发验证 |
| `accepted` | 已完成业务验收 | 第 15 节验收标准全部通过 |

## 公共规范

| 编号 | 规范 | 状态 | 负责人 | 更新时间 |
| --- | --- | --- | --- | --- |
| 01 | [多组件版本与发布治理](01-version-release-governance.md) | `accepted` | Glaux 项目维护者 | 2026-09-23 |
| 02 | [单体多包（Monorepo）工作区治理](02-monorepo-workspace/README.md) | `implemented`（双工作区、TS 7.x、`@glaux/contracts`、依赖门禁与便携发包已实现；待推送验证四平台 CI） | Glaux 项目维护者 | 2026-12-20 |

## Feature SDD

| 编号 | Feature | 状态 | 负责人 | 更新时间 |
| --- | --- | --- | --- | --- |
| 00 | [内置参考智能体与本地会话管理](feats/00-reference-agent-conversations/README.md) | `implemented`（v1.1 图像附件 D-021） | Glaux 项目维护者 | 2026-10-24 |
| 01 | [双模式外壳 Focus / Workbench](feats/01-dual-mode-shell/README.md) | `implemented`（v1.4 舞台常驻 + 浏览器分栏；v1.3 栏宽可拖拽；v1 `accepted`） | Glaux 项目维护者 | 2026-09-27 |
| 02 | [智能体图像标注能力](feats/02-agent-image-annotation/README.md) | `implemented`（建议态实时写回与快照契约 D-12） | Glaux 项目维护者 | 2026-09-23 |
| 03 | [Atlas · 图谱（人工策展的图文案例库）](feats/03-atlas/README.md) | `implemented`（v2.0 上传即入库；v1.2 接入会话 `consult_atlas`） | Glaux 项目维护者 | 2026-10-01 |
| 04 | [统一图像标注工具箱（bbox/polygon/brush）](feats/04-unified-annotation-toolbox/README.md) | `implemented`（v1.1 编辑区四类模型；v1 浏览器走查验收待补） | Glaux 项目维护者 | 2026-09-27 |
| 05 | [键盘可达性与全局快捷键](feats/05-keyboard-shortcuts-a11y/README.md) | `implemented` | Glaux 项目维护者 | 2026-09-27 |
| 06 | [统一图标系统](feats/06-icon-system/README.md) | `implemented` | Glaux 项目维护者 | 2026-08-19 |
| 07 | [自然图像 SAM 演示集合](feats/07-natural-image-sam-demo/README.md) | `implemented`（真实 SAM 两图验证通过，建议态 UI 待验收；§2/§7.5 由 08 接管） | Glaux 项目维护者 | 2026-09-23 |
| 08 | [数据导入优先的文件栏](feats/08-data-import-first-explorer/README.md) | `implemented`（业务验收待确认） | Glaux 项目维护者 | 2026-09-25 |
| 09 | [基本对话 Docker 发行包](feats/09-chat-distribution/README.md) | `superseded`（由 SDD 24 取代） | Glaux 项目维护者 | 2026-10-08 |
| 10 | [视觉对象与数据源收敛](feats/10-object-convergence/README.md) | `ready`（W0～W3 已准出；W4～W7 代码与自动门禁完成，人工验收递延） | Glaux 项目维护者 | 2026-09-27 |
| 11 | [视频理解 harness](feats/11-video-understanding-harness/README.md) | `ready`（一期仅 Qwen；P1～P5 已实现，待真实视频基本流程验收；标注集评测后置） | Glaux 项目维护者 | 2026-09-25 |
| 12 | [主题切换（深色 / 浅色）与强调色](feats/12-theme-switch/README.md) | `implemented`（v1.1 自定义强调色；Workbench 浏览器走查与业务验收待补） | Glaux 项目维护者 | 2026-09-25 |
| 13 | [项目文件夹与并行会话](feats/13-project-folder-sessions/README.md) | `implemented`（P1 通用图像与视频、P2 CT/WSI；真实模型走查、上传节点用例、业务验收待补） | Glaux 项目维护者 | 2026-09-25 |
| 14 | [项目文本文件预览与读取](feats/14-project-text-preview/README.md) | `implemented`（真实模型走查、Workbench 走查、业务验收待补） | Glaux 项目维护者 | 2026-09-26 |
| 15 | [智能体插件契约与权限引擎](feats/15-agent-plugins-permissions/README.md) | `implemented`（业务验收待补） | Glaux 项目维护者 | 2026-10-02 |
| 16 | [智能体基础工具与会话工作区](feats/16-agent-basic-tools/README.md) | `implemented`（业务验收待补） | Glaux 项目维护者 | 2026-10-02 |
| 17 | [智能体 Skills 与提示词管理](feats/17-agent-skills-prompts/README.md) | `implemented`（业务验收待补） | Glaux 项目维护者 | 2026-10-02 |
| 18 | [子智能体](feats/18-agent-subagents/README.md) | `implemented`（业务验收待补） | Glaux 项目维护者 | 2026-10-02 |
| 19 | [上下文管理](feats/19-context-management/README.md) | `implemented`（业务验收待补） | Glaux 项目维护者 | 2026-10-24 |
| 20 | [提示词随界面语言切换](feats/20-prompt-language/README.md) | `implemented`（真实模型走查、业务验收待补） | Glaux 项目维护者 | 2026-10-05 |
| 21 | [运行轨迹](feats/21-run-trajectory/README.md) | `implemented`（维护者初步验收通过，正式业务验收待补） | Glaux 项目维护者 | 2026-10-24 |
| 22 | [智能体看图：缩放与复核](feats/22-agent-visual-inspection/README.md) | `implemented` | Glaux 项目维护者 | 2026-10-05 |
| 23 | [标注标签与管理](feats/23-annotation-labels/README.md) | `implemented` | Glaux 项目维护者 | 2026-10-06 |
| 24 | [完整版分发与一键安装](feats/24-distribution-install/README.md) | `implemented`（0.5.1 已发布，四平台安装冒烟与 Pages 部署通过；人工验收待补；取代 09） | Glaux 项目维护者 | 2026-10-27 |
| 25 | [可选模型组件（Model Packs）](feats/25-optional-model-packs/README.md) | `implemented` | Glaux 项目维护者 | 2026-10-28 |
| 26 | [开集目标检测（Open-Vocabulary Detection）](feats/26-open-vocabulary-detection/README.md) | `implemented` | Glaux 项目维护者 | 2026-10-29 |

## 维护约定

- Feature 文档路径固定为 `feats/<NN>-<name>/README.md`。
- 每份 Feature SDD 使用第 0～17 节的统一结构。
- 状态变化、契约变化和非兼容决策必须同步更新 Feature 文档及本索引。
- `ready` 文档不得保留未关闭的开放问题；无法当场确定的事项应降级为 `draft`。
- 实现计划引用 SDD 的稳定章节与决策编号，不另行发明产品边界。
