# AGENTS.md

本文件面向在本仓库工作的编码智能体，只写从代码推不出的规则。

## 先读

- [纲领](docs/roadmaps/charter.zh-CN.md)：定位、领域、边界。
- [仓库骨架总览](docs/architecture.zh-CN.md)：目录与运行时。
- [SDD 索引](docs/sdd/README.md)：Feature 清单与状态；再读任务对应的 Feature SDD。

## 文档规则

- 文档分活文档（`kind: living`）和记录（`kind: record`），完整规则见 [docs/README.md](docs/README.md)「文档类型：活文档与记录」。
- 判断现状只看活文档；记录只用于追溯。
- 改了行为、接口、路径或配置，在同一提交里更新对应的活文档：SDD、操作手册（runbook）、仓库骨架总览、组件 README。
- 活文档只写最新结论，不加变更记录或修订历史。
- 记录进入终态后不改正文，只改 frontmatter 的 `status`、`superseded_by`。
- 在 `docs/` 下新建 Markdown 文档时写 frontmatter（`kind`、`status`，例外见 [docs/README.md](docs/README.md)），命名遵循同一文件的规约。
- `.qoder/` 等本地自动生成的知识库不是事实来源。
- 写作言简意赅，不用比喻和类比，用业界通行术语。

## 脚本规则

- `.ps1` 含非 ASCII 字符时存成 UTF-8 with BOM。Windows PowerShell 5.1 按系统 ANSI 解码无 BOM 文件，中文注释的尾字节可能被解成反引号，把下一行代码并进注释，症状是变量莫名取到空值。
- 经 `irm … | iex` 直接执行的脚本（`scripts/release/install.ps1`）保持纯 ASCII：字符串开头的 BOM 会被当成命令名的一部分，`iex` 报「无法将 … 项识别为 cmdlet」。

## 视觉与图表

- 绘制 Glaux 相关的 SVG（架构图、流程图、统计图表等）前，先读 [glaux-svg-diagrams 规范](.agents/skills/glaux-svg-diagrams/SKILL.md) 并按其中配色、页眉与模板执行。
