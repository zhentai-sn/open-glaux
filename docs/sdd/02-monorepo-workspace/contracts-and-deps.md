---
kind: living
status: ready
title: 公共工程规范 02-C · 跨包依赖方向、预留包位与自动化门禁
---

# 跨包依赖方向、预留包位与自动化门禁

> 所属规范：[公共工程规范 02 · 单体多包工作区治理](README.md) · 状态：`ready`

---

## 1. 架构层级与包映射

本仓库的包依赖方向必须严格服从 [Glaux 架构设计（环境与数据优先）](../../designs/2026-12-19-001-glaux-env-first-architecture.zh-CN.md) 的分层边界：

| 架构层 | 对应目录与包 | 角色说明 |
| --- | --- | --- |
| **L3-A 智能体适配层** | `apps/mcp-server`（`@glaux/mcp-server`，预留） | 外部智能体（DeepSeek Harness、Claude Code、Codex、OpenCode）的一等接入入口 |
| **L3-B 应用层** | `apps/frontend`（`@glaux/frontend`）、`apps/agent-runtime`（`@glaux/agent-runtime`）、`apps/launcher`（`@glaux/launcher`） | 前端查看器与审校画布、内置 Glaux Agent、零依赖启停器 |
| **L2 环境层 + L1 数据层** | `apps/backend`（`glaux-backend`）、`packages/science-core`（`glaux-core`） | 协议与画布总线、观测空间、算法与工具执行、验证器与多模态数据底座 |
| **跨端共享契约** | `packages/contracts`（`@glaux/contracts`） | 跨应用共享的领域类型、坐标与画布控制协议 |
| **重模型隔离区** | `models/*`（不在 Workspace 内） | 独立 venv 子进程运行的深度学习分割/检测模型 |

---

## 2. 合法依赖拓扑与禁区矩阵

### 2.1 有向无环依赖图

```mermaid
graph TD
    subgraph "apps/（可独立运行应用）"
        MCP["apps/mcp-server<br/>[预留 · L3-A]"]
        FE["apps/frontend<br/>[L3-B]"]
        AR["apps/agent-runtime<br/>[L3-B]"]
        LA["apps/launcher<br/>[零依赖 CLI]"]
        BE["apps/backend<br/>[L2 / L1]"]
    end

    subgraph "packages/（共享库与契约）"
        CT["packages/contracts<br/>[@glaux/contracts]"]
        SC["packages/science-core<br/>[glaux-core]"]
    end

    subgraph "models/（隔离区）"
        MD["models/*<br/>[独立 venv]"]
    end

    MCP -- "workspace:*" --> CT
    FE -- "workspace:*" --> CT
    AR -- "workspace:*" --> CT
    BE -- "uv workspace" --> SC

    MCP -. "HTTP / SSE / Canvas Bus" .-> BE
    FE -. "HTTP / SSE" .-> BE
    FE -. "HTTP / SSE" .-> AR
    AR -. "HTTP" .-> BE
    BE -. "subprocess" .-> MD
```

实线为源码/包级依赖，虚线为进程间通信（HTTP / SSE / 子进程）。

### 2.2 禁止依赖清单（硬门禁）

| 规则编号 | 禁止行为 | 原因 |
| --- | --- | --- |
| **DEP-1** | `apps/*` 之间通过源码路径或 `workspace:*` 互相导入 | 防止应用层耦合；跨进程一律通过协议与 `@glaux/contracts` 通信 |
| **DEP-2** | `packages/*` 反向依赖任何 `apps/*` | 维持单向无环依赖，防止共享库被具体应用污染 |
| **DEP-3** | `apps/mcp-server` 依赖 `apps/agent-runtime` | 外部智能体必须能绕过内置 Glaux Agent 直接对接环境层与画布 |
| **DEP-4** | `packages/contracts` 依赖 `react`、`dom`、`fastify` 或 `node:*` | 保证契约包可在浏览器与 Node 双端无条件复用 |
| **DEP-5** | `packages/science-core` 依赖 `fastapi`、`uvicorn` 或任何 LLM SDK | 保持科学内核无头、纯计算、可离线复现 |
| **DEP-6** | `apps/backend` 直接依赖 LLM SDK（`openai`、`anthropic`、`google-genai` 等）或 `tensorflow` / `torch` | 维持“唯一 LLM 进程”与“重模型子进程隔离”不变量 |
| **DEP-7** | `apps/launcher` 引入任何三方 `dependencies` 或导入其他工作区包 | 保证安装版与源码态脱离 `node_modules` 仍能引导启动 |
| **DEP-8** | 通过 `../` 跨出本包根目录直接导入其他包内部未导出源码 | 强制经过包的显式 `exports` 或 Python 包名导入 |

---

## 3. `apps/mcp-server` 预留包位契约

为支持后续 `L3-A 智能体适配层`（面向 DeepSeek Harness、Claude Code、Codex、OpenCode 的一等 MCP 与画布控制入口），本规范提前冻结其包位与边界：

- **本阶段落盘内容**：仅创建 `apps/mcp-server/README.md`，明确其定位、目标传输协议（stdio / Streamable HTTP）、允许依赖（`@glaux/contracts` + MCP SDK）与禁止耦合（不得依赖 `apps/agent-runtime`）。
- **本阶段不落盘内容**：不创建业务代码、不创建 `package.json`（避免向当前构建与发布包注入空包），待 MCP 适配层 Feature SDD 升格 `ready` 后再加入构建与发布流水线。
- **契约先行**：`@glaux/contracts/canvas` 在 Phase 3 即预留画布焦点与叠加控制类型定义，确保后续接入时 `apps/frontend` 与 `apps/mcp-server` 共享同一契约。

---

## 4. 跨语言契约对齐策略（Python ↔ TypeScript）

Backend（Python Pydantic）与前端/运行时（TypeScript）之间暂不引入重型跨语言代码生成框架，采用轻量确定性对齐策略：

1. **数据面真源**：`apps/backend` 的 Pydantic 模型与 FastAPI OpenAPI 规范为 `/objects`、`/annotations`、`/projects`、`/task/run` 等 REST 契约的事实源。
2. **TS 端单一消费源**：所有 TS 端对后端响应与请求结构的类型声明集中在 `@glaux/contracts`，禁止在 `apps/frontend` 与 `apps/agent-runtime` 中各自重复声明。
3. **契约防漂移校验**：新增或修改后端接口字段时，必须在同一 PR 内同步更新 `@glaux/contracts` 并由单元测试验证序列化夹具一致；后续可按需在 CI 增加 OpenAPI Schema 快照比对。

---

## 5. CI 自动化门禁规范

### 5.1 新增工作区依赖门禁脚本：`scripts/ci/check-workspace-deps.mjs`

编写零第三方依赖的 Node 校验脚本，纳入 `make test` 与 `.github/workflows/ci.yml`，逐项执行以下静态校验（任一失败退出码为 `1` 并打印违规文件路径与规则编号）：

1. 校验 `pnpm-workspace.yaml` 与根 `pyproject.toml` 成员声明互不重叠，且 `models/*` 未出现在任何 workspace 成员列表中。
2. 扫描所有 TS 包 `package.json` 的 `dependencies` / `devDependencies` / `peerDependencies`，执行 **DEP-1 ～ DEP-4、DEP-7** 检查。
3. 扫描 `apps/*/src` 与 `packages/*/src` 的 `import` / `export ... from` 语句，阻断跨包相对路径越界导入（**DEP-8**）。
4. 扫描 `apps/launcher/*.mjs`，确保所有非相对导入均以 `node:` 开头（**DEP-7**）。
5. 扫描 `apps/backend/pyproject.toml` 与 `packages/science-core/pyproject.toml`，执行 **DEP-5、DEP-6** 检查，并校验 `apps/backend/app/` 中不存在 `sys.path` 写入调用。

### 5.2 既有门禁脚本迁移：`scripts/ci/check-modality-literals.sh`

按目录迁移更新扫描路径（规则口径不变，仍以 `--strict` 阻断门禁）：

| 原扫描路径 | 迁移后扫描路径 |
| --- | --- |
| `frontend/src`（除 `plugins/`、`i18n/`、`test/`） | `apps/frontend/src`（除 `plugins/`、`i18n/`、`test/`） |
| `backend/app`（除 `sources/`、`detectors/`） | `apps/backend/app`（除 `sources/`、`detectors/`） |
| `agent-runtime/src`（仅报告） | `apps/agent-runtime/src`（仅报告） |

---

## 6. 本专题验收检查项

- [ ] `apps/mcp-server/README.md` 占位文档已落位，明确 `L3-A` 包边界与禁止耦合规则。
- [ ] `scripts/ci/check-workspace-deps.mjs` 已实现并接入 `make test` 与 CI，覆盖 **DEP-1 ～ DEP-8** 与 `sys.path` 禁令。
- [ ] 为 `check-workspace-deps.mjs` 提供正反例自动化测试（模拟跨应用导入、`launcher` 新增三方依赖、`backend` 出现 `sys.path.insert` 时均能稳定拦截）。
- [ ] `scripts/ci/check-modality-literals.sh --strict` 适配新路径后门禁总数仍为 `0`。
