---
kind: living
status: implemented
title: 公共工程规范 02 · 单体多包（Monorepo）工作区治理
---

# 公共工程规范 02 · 单体多包（Monorepo）工作区治理

## 0. 文档状态

| 字段 | 内容 |
| --- | --- |
| 状态 | `implemented` |
| 当前阶段 | Phase 1～5 全部代码重构、双工作区、依赖门禁与本地打包验证完成；待推送后验收四平台 GitHub Actions CI |
| 关联主 SDD | [Glaux SDD 索引](../README.md) · [SDD 01 版本治理](../01-version-release-governance.md) · [SDD 24 分发与安装](../feats/24-distribution-install/README.md) |
| 架构依据 | [Glaux 架构设计（环境与数据优先）](../../designs/2026-12-19-001-glaux-env-first-architecture.zh-CN.md) |
| 负责人 | Glaux 项目维护者 |
| 最后更新 | 2026-12-20 |

> 状态合法值仅四个：`draft` → `ready` → `implemented` → `accepted`。

### 子规范目录

本规范按职责拆分为总纲与四份专题契约，所有子规范与本文件共同构成公共工程规范 02 的完整边界：

| 文档 | 职责范围 |
| --- | --- |
| [README.md](README.md)（本文件） | 总纲：目录拓扑、架构映射、通用规则、迁移阶段、验收标准与决策记录 |
| [python-workspace.md](python-workspace.md) | Python `uv` Workspace、去 `sys.path` 注入、锁文件合并与重模型 venv 硬隔离 |
| [ts-workspace.md](ts-workspace.md) | `pnpm` Workspace、`tsconfig` 基线统一、`@glaux/contracts` 与 `@glaux/launcher` 零依赖约束 |
| [contracts-and-deps.md](contracts-and-deps.md) | `L3-A / L3-B → L2 → L1` 跨包依赖矩阵、预留包位契约与自动化门禁 |
| [build-test-release.md](build-test-release.md) | `Makefile`、GitHub Actions CI、版本矩阵（SDD 01）与四平台分发（SDD 24）联动 |

---

## 1. 本规范负责什么

本规范定义 Glaux 仓库重构为标准 **双语言单体多包（Polyglot Monorepo）** 的工程契约：

- 统一全仓顶层目录为 `apps/`（可独立运行的进程与入口）+ `packages/`（可复用的内部库与契约包）+ `models/`（隔离重模型区）。
- 在 Python 侧启用 **`uv` Workspace**，消除运行期 `sys.path` 注入，让 `glaux-backend` 以标准依赖方式引用 `glaux-core`。
- 在 Node / TypeScript 侧启用 **`pnpm` Workspace**，统一 TypeScript 编译基线，并抽离跨端共享契约包 `@glaux/contracts`。
- 在包拓扑与依赖矩阵中为 `L3-A 智能体适配层`（`apps/mcp-server`）预留独立包位与边界约束（本阶段不编写业务代码）。
- 同步规范构建、测试、CI 门禁、版本治理（SDD 01）与四平台打包升级（SDD 24）的零回归要求。

---

## 2. 本规范不负责什么

| 相邻能力 | 归属 |
| --- | --- |
| 各业务 Feature 的功能需求、UI 交互与业务验收 | 对应 `docs/sdd/feats/<NN>-<name>/README.md` |
| `apps/mcp-server` 的具体 MCP 工具清单与画布控制业务实现 | 后续独立的 MCP 适配层 Feature SDD |
| 重模型（TensorFlow / PyTorch / StarDist / TotalSegmentator / OVD）的算法与权重分发 | `models/` 与 [SDD 25](../feats/25-optional-model-packs/README.md) / [SDD 26](../feats/26-open-vocabulary-detection/README.md) |
| 组件语义化版本号递增规则与 Git 标签命名策略 | [SDD 01 多组件版本与发布治理](../01-version-release-governance.md) |
| 第三方重型构建编排框架（如 Bazel / Nx） | 明确不引入；沿用 `pnpm -r` + `uv` + `Makefile` |

---

## 3. 当前阶段目标

1. 消除当前“松散子项目 + 手工 `cd` 编排 + `sys.path` 注入 + 跨端手写重复类型 + TS 5.x/7.x 版本分裂”五类结构债。
2. 建立 `apps/` 与 `packages/` 清晰分层，使代码目录与 [Glaux 架构设计](../../designs/2026-12-19-001-glaux-env-first-architecture.zh-CN.md) 的 `L3 / L2 / L1` 边界一一对应。
3. 保证既有全仓测试、Lint、版本校验、四平台 CI 与 `v0.5.1 → 后续版本` 的 `glaux update` 路径全部通过且无回归。

---

## 4. 输入来源

- 现行仓库结构与脚本：[Makefile](../../../Makefile)、[scripts/version_matrix.py](../../../scripts/version_matrix.py)、[scripts/release/build-package.mjs](../../../scripts/release/build-package.mjs)、[scripts/ci/check-modality-literals.sh](../../../scripts/ci/check-modality-literals.sh)。
- 现行组件清单：`frontend/package.json`、`agent-runtime/package.json`、`backend/pyproject.toml`、`science-core/pyproject.toml`。
- 现行启动与分发流程：`launcher/glaux.mjs`、`scripts/release/install.sh`、`scripts/release/install.ps1`、`.github/workflows/ci.yml`、`.github/workflows/release.yml`。

---

## 5. 目标目录拓扑与包清单

### 5.1 仓库顶层结构

```text
open-glaux/
├── package.json                  # 根 pnpm workspace 清单（private: true, packageManager）
├── pnpm-workspace.yaml           # TS workspace 成员声明
├── pnpm-lock.yaml                # 统一 TS 锁文件
├── .npmrc                        # pnpm 依赖隔离与跨平台配置
├── tsconfig.base.json            # 全仓 TS 7.x 编译基线
├── pyproject.toml                # 根 uv workspace 清单（[tool.uv.workspace]）
├── uv.lock                       # 统一 Python 锁文件
├── VERSION / CHANGELOG.md        # 产品级版本与发布日志（SDD 01）
├── Makefile                      # 跨语言开发、校验与发布编排入口
│
├── apps/                         # 可独立启动的运行时进程与入口应用
│   ├── frontend/                 # @glaux/frontend      · L3-B 多模态查看器、审校与轨迹 UI
│   ├── agent-runtime/            # @glaux/agent-runtime · L3-B Glaux Agent 运行时
│   ├── backend/                  # glaux-backend        · L2/L1 FastAPI 环境与数据面服务
│   ├── launcher/                 # @glaux/launcher      · 零依赖启停器与 Windows 桌面入口
│   └── mcp-server/               # @glaux/mcp-server    · [预留] L3-A 外部智能体 MCP 与画布适配层
│
├── packages/                     # 被 apps 复用的内部库与契约包（无独立服务进程）
│   ├── contracts/                # @glaux/contracts     · 跨端共享类型与 Schema 契约
│   └── science-core/             # glaux-core           · L2 无头算法、标定、测量、验证器与注册表
│
├── models/                       # [排除在 uv workspace 外] 重模型隔离运行时与独立 venv
├── data/                         # 数据集资产
├── scripts/                      # 治理脚本、CI 门禁、评测与发布打包
└── docs/                         # 活文档与记录
```

### 5.2 目录归属判据

| 顶层目录 | 归属判据 | 是否进 Workspace |
| --- | --- | --- |
| `apps/*` | 拥有独立运行入口（HTTP 服务、Web 构建产物、CLI 进程、MCP Server） | 是（按语言分属 `pnpm` 或 `uv`） |
| `packages/*` | 被一个或多个 `apps/*` 导入的库或契约包，不独立启动监听端口 | 是（按语言分属 `pnpm` 或 `uv`） |
| `models/*` | 含重型框架（TF / PyTorch）的隔离子进程资产，运行于独立 venv | **否**（强制隔离） |
| `scripts/*` | 仓库级治理、CI、评测与打包工具脚本 | 否 |

---

## 6. 分阶段迁移流程

重构必须分阶段提交，每阶段结束时全仓测试与门禁须保持全绿，禁止一次性大爆炸改写：

```mermaid
flowchart TD
    P0[Phase 0 · 规范冻结<br/>SDD 02 进入 ready] --> P1[Phase 1 · 目录迁移与路径对齐<br/>git mv 到 apps/ 与 packages/]
    P1 --> P2[Phase 2 · Python uv Workspace<br/>根 pyproject.toml · 去 sys.path 注入]
    P2 --> P3[Phase 3 · TS pnpm Workspace<br/>pnpm-workspace.yaml · 统一 TS 基线 · 建 @glaux/contracts]
    P3 --> P4[Phase 4 · 门禁、版本矩阵与分发闭环<br/>依赖边界检查 · SDD 01/24 联动 · 四平台 CI 冒烟]
    P4 --> P5[Phase 5 · 活文档同步<br/>architecture.zh-CN.md · runbooks · AGENTS.md]
```

---

## 7. 核心不变量与工程规则

1. **R1 双工作区单锁文件**：仓库根目录维护唯一 `pnpm-lock.yaml`（TS 侧）与唯一 `uv.lock`（Python 侧）；严禁在子包目录残留独立 `package-lock.json` 或子包 `uv.lock`。
2. **R2 零 `sys.path` 注入**：`apps/backend` 必须通过 `uv` workspace 依赖声明导入 `glaux-core`，禁止在运行期修改 `sys.path` 拼接源码路径。
3. **R3 重模型硬隔离不变**：`models/*` 与可选模型包（SDD 25/26）绝不纳入根 `uv` workspace；主进程 `apps/backend` 仍严禁直接依赖 `tensorflow` 或 `torch`。
4. **R4 启动器零第三方依赖**：`apps/launcher` 只允许使用 Node.js 内置模块（`node:*`），其 `package.json` 的 `dependencies` 必须为空，由 CI 自动校验。
5. **R5 发布产物零符号链接**：开发态 `pnpm` 使用严格依赖隔离；但发布打包产物（`glaux-<version>.tar.gz` / `.zip`）内部严禁包含符号链接与原生 `.node` 扩展，确保 Windows 免管理员权限解压运行。
6. **R6 升级向后兼容**：`v0.5.1` 及更早安装版执行 `glaux update` 时会调用新包内的 `launcher/glaux.mjs`，发布归档顶层入口路径兼容规约见 [build-test-release.md](build-test-release.md)。
7. **R7 预留包位不越界**：`apps/mcp-server` 在本阶段仅保留目录占位（`README.md` 与包边界规则），不纳入构建产物、不新增未规划的运行进程。
8. **R8 架构三条既有不变量继续有效**：只有 `agent-runtime`（及未来外部智能体）与 LLM 通信；`glaux_core.tasks.REGISTRY` 是标定能力唯一来源；单向依赖不可反转。

---

## 8. 涉及对象

| 对象 | 责任 | 详述文档 |
| --- | --- | --- |
| Root `pyproject.toml` / `uv.lock` | 统一 Python 依赖解析、成员声明与开发虚拟环境 | [python-workspace.md](python-workspace.md) |
| Root `package.json` / `pnpm-workspace.yaml` / `pnpm-lock.yaml` | 统一 Node/TS 工作区依赖、脚本编排与锁文件 | [ts-workspace.md](ts-workspace.md) |
| `@glaux/contracts` | 跨 TS 包共享领域与协议类型单一事实源 | [ts-workspace.md](ts-workspace.md)、[contracts-and-deps.md](contracts-and-deps.md) |
| Dependency Gate | CI 自动化检查包间引用方向与禁区依赖 | [contracts-and-deps.md](contracts-and-deps.md) |
| `scripts/version_matrix.py` | 校验产品与组件版本矩阵及工作区注册一致性 | [build-test-release.md](build-test-release.md) |
| `scripts/release/build-package.mjs` | 基于 `pnpm deploy` 与 `uv export` 生成跨平台便携发行包 | [build-test-release.md](build-test-release.md) |

---

## 9. 数据与清单要求

组件原生清单路径迁移对照表（同步更新 SDD 01 §9 与 `scripts/version_matrix.py`）：

| 范围 | 迁移前事实源 | 迁移后事实源 | 包名 | 独立发版 |
| --- | --- | --- | --- | --- |
| Product | `/VERSION` | `/VERSION` | — | 是 |
| Frontend | `/frontend/package.json` | `/apps/frontend/package.json` | `@glaux/frontend` | 是 |
| Agent Runtime | `/agent-runtime/package.json` | `/apps/agent-runtime/package.json` | `@glaux/agent-runtime` | 是 |
| Backend | `/backend/pyproject.toml` | `/apps/backend/pyproject.toml` | `glaux-backend` | 是 |
| science-core | `/science-core/pyproject.toml` | `/packages/science-core/pyproject.toml` | `glaux-core` | 是 |
| Contracts（新增） | — | `/packages/contracts/package.json` | `@glaux/contracts` | 否（工作区内部包，随产品演进） |
| Launcher（纳管） | `/launcher/`（无清单） | `/apps/launcher/package.json` | `@glaux/launcher` | 否（随产品发布） |
| MCP Server（预留） | — | `/apps/mcp-server/README.md` | `@glaux/mcp-server` | 暂不发版 |

> 注：保持 `scripts/version_matrix.py` 对外输出的范围键名（`product`、`frontend`、`backend`、`agent-runtime`、`science-core`）不变，确保既有 CHANGELOG 矩阵格式与 SDD 01 标签规范零破坏。

---

## 10. 重复执行与幂等规则

- `pnpm install --frozen-lockfile` 与 `uv sync --frozen` 重复执行不得改写锁文件或产生未跟踪脏文件。
- `make test`、`make lint`、`make version-check` 与依赖边界检查均为只读校验，可重复执行且结果确定。
- `node scripts/release/build-package.mjs` 每次执行先清空临时暂存区再重新构建，结果不依赖本机残留 `node_modules` 状态。

---

## 11. 生命周期规则

本规范采用标准 SDD 生命周期：`draft` → `ready` → `implemented` → `accepted`。

- 仅当 §17 待确认问题归零且经维护者评审通过后，本文件及四份子规范统一升格为 `ready`，进入实现计划编写。
- 代码迁移分阶段合入期间，每完成一个 Phase 同步更新对应受影响的活文档；全部 Phase 验收通过后升格为 `implemented`。

---

## 12. 审计与门禁事件

- 每次 PR / Push 经 `.github/workflows/ci.yml` 在 Linux / macOS (ARM + Intel) / Windows 四平台自动执行：
  1. 锁文件冻结安装（`pnpm install --frozen-lockfile`、`uv sync --frozen`）；
  2. 模态字面量门禁（`check-modality-literals.sh --strict`）；
  3. 版本矩阵校验（`scripts/test_version_matrix.py`）；
  4. 跨包依赖方向与禁区门禁（`scripts/ci/check-workspace-deps.mjs`）；
  5. 四包单元测试与静态类型/Lint 校验。

---

## 13. 异常与回退处理

| 异常场景 | 处理策略 |
| --- | --- |
| Windows 下 `pnpm` 符号链接或长路径失败 | 在 `.npmrc` 显式约束跨平台策略；CI `windows-2022` 作为阻断门禁；详见 [ts-workspace.md](ts-workspace.md) |
| TypeScript 版本统一引发类型报错 | Phase 3 先锁定单一主版本（见 §16 D-4）并集中修复类型错误后再合并，不留双版本 |
| `uv export` 导出本地路径依赖导致安装器找不到 `glaux-core` | 安装阶段显式 `--no-emit-workspace` + 安装本地 `packages/science-core` 源码包；详见 [python-workspace.md](python-workspace.md) 与 [build-test-release.md](build-test-release.md) |
| 某迁移 Phase 导致四平台任一平台冒烟失败 | 阻断合并；仅在当前分支回退该 Phase 提交，不污染 `main` |

---

## 14. 与其他 SDD 的联动关系

| 关联规范 | 联动影响 |
| --- | --- |
| [SDD 01 多组件版本与发布治理](../01-version-release-governance.md) | 同步更新 §4 / §9 的路径清单与锁文件校验说明（`package-lock.json` → 根 `pnpm-lock.yaml`、两份 `uv.lock` → 根 `uv.lock`） |
| [SDD 10 视觉对象与数据源收敛](../feats/10-object-convergence/README.md) | `scripts/ci/check-modality-literals.sh` 扫描路径从 `frontend/src`、`backend/app`、`agent-runtime/src` 迁移至 `apps/*` |
| [SDD 24 完整版分发与一键安装](../feats/24-distribution-install/README.md) | `build-package.mjs`、`launcher/glaux.mjs`、`build-windows.ps1`、`smoke.mjs` 适配新路径并保持升级兼容 |
| [仓库骨架总览](../../architecture.zh-CN.md) | 迁移完成后同步更新仓库文件树、启动命令与依赖说明 |

---

## 15. 验收标准

### 目录与工作区结构
- [x] 仓库根目录形成标准 `apps/` + `packages/` + `models/` 布局，旧顶层目录 `frontend/`、`agent-runtime/`、`backend/`、`science-core/`、`launcher/` 迁移完毕且无残留。
- [x] `apps/mcp-server/` 预留包位已建立占位说明与依赖门禁登记，不引入未规划业务代码。

### Python `uv` Workspace
- [x] 根 `pyproject.toml` 与唯一根 `uv.lock` 生效，`apps/backend` 通过标准依赖声明导入 `glaux-core`。
- [x] `apps/backend/app/config.py` 中 `sys.path.insert` 注入代码已彻底移除，且 `apps/backend` 与 `packages/science-core` 测试全绿。
- [x] `models/*` 未进入 `uv` workspace，主进程无 `tensorflow` / `torch` 直接依赖。

### Node / TypeScript `pnpm` Workspace
- [x] 根 `package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml` 与 `tsconfig.base.json` 生效，子包无残留 `package-lock.json`。
- [x] `@glaux/frontend` 与 `@glaux/agent-runtime` 统一至同一 TypeScript 主版本（`7.0.2`，前端搭配 `oxlint` + Vite 6）并全部通过 `typecheck`、`lint` 与单元测试。
- [x] `@glaux/contracts` 已建立并迁入五组核心跨端契约（对象、观测、标注、画布控制、会话），两应用均经 `workspace:*` 消费。
- [x] `@glaux/launcher` 通过零第三方运行时依赖门禁。

### 门禁、CI 与四平台分发
- [x] `scripts/ci/check-workspace-deps.mjs` 跨包依赖方向门禁在本地与 CI 配置中生效，违规导入用例已通过自动化测试拦截验证。
- [x] `scripts/version_matrix.py --check` 与 `scripts/test_version_matrix.py` 适配新路径与根锁文件并通过。
- [x] `pnpm -r build`、`pnpm -r lint`、`pnpm -r test`、Python 双包 `pytest` + `ruff` 与 `check-modality-literals.sh --strict` 在新结构下全部通过。
- [x] `node scripts/release/build-package.mjs` 生成的 `.tar.gz` 与 `.zip` 通过零符号链接与零 `.node` 扩展校验，并已验证 `apps/launcher/glaux.mjs` 与 `launcher/glaux.mjs` 兼容垫片均可正常启动。
- [ ] `.github/workflows/ci.yml` 与 `release.yml` 推送远端后在四平台 Runner 完成云端冒烟验收。
- [x] `docs/sdd/01-version-release-governance.md`、`docs/architecture.zh-CN.md`、`docs/runbooks/*` 路径全部同步更新。

---

## 16. 决策记录

| 编号 | 决策 | 备选 | 选择理由 | 时间 |
| --- | --- | --- | --- | --- |
| D-1 | 采用 `apps/` + `packages/` 全面分层目录 | 保留现有顶层目录只加 `packages/` | 与新架构分层彻底对齐，避免历史目录与新包混排 | 2026-12-19 |
| D-2 | Node / TS 侧采用 `pnpm` Workspaces | `npm` Workspaces | 严格依赖隔离防幽灵依赖、统一内容寻址缓存、原生支持 `workspace:*` 与 `pnpm deploy` | 2026-12-19 |
| D-3 | Python 侧采用 `uv` Workspace | 维持独立 `.venv` + `sys.path` 注入 | 与现有 `uv` 工具链零摩擦统一，消除非标准路径注入并统一解析 | 2026-12-19 |
| D-4 | 在拓扑与门禁中预留 `apps/mcp-server` 包位 | 暂不预留 | 为 `L3-A 智能体适配层` 一等能力提前冻结包位置与依赖方向 | 2026-12-19 |
| D-5 | 不引入 Turborepo / Nx / Bazel 等重型编排器 | 引入 Turborepo / Nx | 当前仅 4～6 个活跃包且横跨 Python/TS，`pnpm -r` + `uv` + `Makefile` 维护成本最低 | 2026-12-19 |
| D-6 | `apps/launcher` 放 `apps/` 且强制零三方依赖 | 放根 `launcher/` 或 `packages/launcher` | 属于独立 CLI 入口进程归 `apps/`；零依赖保证安装版免装依赖即可引导启动 | 2026-12-19 |
| D-7 | 全仓 TypeScript 统一升级至 `7.x` | 降级收敛至 `5.8/5.9` | 对齐 `agent-runtime` 既有 `7.0.2` 基线，统一原生编译速度与单主版本工具链，避免双版本分裂 | 2026-12-20 |
| D-8 | 发布归档内部同步采用 `apps/` + `packages/` 布局，并在归档根保留 `launcher/glaux.mjs` 转发垫片 | 归档维持平铺旧布局 | 源码态与安装态路径模型完全统一；转发垫片保证已安装的 `v0.5.1` 执行 `glaux update` 零破坏 | 2026-12-20 |

---

## 17. 待确认问题

- 无。
