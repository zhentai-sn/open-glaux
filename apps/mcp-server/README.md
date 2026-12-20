# `@glaux/mcp-server`（预留包位 · L3-A 智能体适配层）

> 所属规范：[公共工程规范 02 · 单体多包工作区治理](../../docs/sdd/02-monorepo-workspace/README.md) · [跨包依赖方向与预留包位](../../docs/sdd/02-monorepo-workspace/contracts-and-deps.md)

## 定位

本目录为 **L3-A 智能体适配层** 预留独立包位，面向外部通用或专用智能体（DeepSeek Harness、Claude Code、Codex、OpenCode 等）提供标准 MCP Server（stdio / Streamable HTTP）与前端画布控制入口。

## 依赖边界（硬约束）

- **允许依赖**：`@glaux/contracts`（`workspace:*`）与 MCP SDK，并通过 HTTP / SSE / 画布总线与 `apps/backend`、`apps/frontend` 通信。
- **禁止依赖**：不得直接依赖或耦合 `apps/agent-runtime` 或 `apps/frontend` 源码，保证外部智能体在不依赖内置 Glaux Agent 的前提下可独立接入环境层与画布。

## 当前状态

仅保留包位与边界契约占位，尚未包含 `package.json` 或业务代码，不纳入当前构建与发布包；待 MCP 适配层 Feature SDD 升格为 `ready` 后正式激活。
