---
kind: living
status: implemented
title: 公共工程规范 02-B · TypeScript pnpm Workspace 与共享契约包
---

# TypeScript `pnpm` Workspace 与共享契约包

> 所属规范：[公共工程规范 02 · 单体多包工作区治理](README.md) · 状态：`implemented`

---

## 1. 解决的问题

当前仓库的 Node / TypeScript 工程存在四类问题：

1. `frontend/` 与 `agent-runtime/` 各自维护独立 `package-lock.json` 与 `node_modules/`，缺少共享依赖治理。
2. 两端 TypeScript 版本严重分裂：`frontend` 使用 `typescript ^5.6.3`，`agent-runtime` 使用 `typescript 7.0.2`，无法共用 `tsconfig` 与共享包类型。
3. 前端与 `agent-runtime` 之间的会话、焦点、标注、对象与 SSE 事件类型靠两处手工复制维护，易发生静默漂移；未来新增 `apps/mcp-server` 后漂移风险将成倍放大。
4. `launcher/` 没有包清单，也缺少防引入三方依赖的自动化校验。

---

## 2. 根 Workspace 配置与包清单

### 2.1 `pnpm-workspace.yaml`

在仓库根目录新增 `pnpm-workspace.yaml`，显式排除 Python 目录，避免扫描无关文件：

```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "!apps/backend"
  - "!packages/science-core"
```

### 2.2 根 `package.json`

根目录新增 `package.json`（私有，不发 npm）：

```json
{
  "name": "glaux-workspace",
  "private": true,
  "packageManager": "pnpm@10.x",
  "engines": {
    "node": ">=22.19.0"
  }
}
```

- 锁定精确 `packageManager` 版本（实现时写入具体补丁号，配合 Corepack 与 CI `pnpm/action-setup` 保证全员一致）。
- 删除 `apps/frontend/package-lock.json` 与 `apps/agent-runtime/package-lock.json`，统一收口到根 `pnpm-lock.yaml`。

### 2.3 `.npmrc` 跨平台约束

根目录配置 `.npmrc`：

```ini
prefer-workspace-packages=true
link-workspace-packages=true
strict-peer-dependencies=false
auto-install-peers=true
```

- **开发态严格隔离**：不开启全局 `shamefully-hoist=true`，防止子包隐式引用未在自身 `package.json` 声明的幽灵依赖。
- **Windows 兼容约束**：开发态在 Windows 下默认使用 `pnpm` 隔离链接；若在特定沙箱环境受限，遵循项目本地运行指南。**发布产物禁止含任何符号链接**，由发布打包阶段使用独立部署配置处理（详见 [build-test-release.md](build-test-release.md) §4）。

### 2.4 包命名规范

所有工作区 TS/Node 包统一使用 `@glaux/*` 私有作用域：

| 目录 | 包名 | 类型 | 说明 |
| --- | --- | --- | --- |
| `apps/frontend` | `@glaux/frontend` | React + Vite Web 应用 | L3-B 多模态查看器、审校与轨迹 UI |
| `apps/agent-runtime` | `@glaux/agent-runtime` | Node Fastify 服务 | L3-B Glaux Agent 运行时 |
| `apps/launcher` | `@glaux/launcher` | Node CLI / 桌面启动器 | 零三方运行时依赖，仅使用 `node:*` |
| `apps/mcp-server` | `@glaux/mcp-server` | **[预留]** Node MCP Server | L3-A 外部智能体适配层，本阶段仅占位 |
| `packages/contracts` | `@glaux/contracts` | 共享契约库 | 零框架依赖，跨端复用类型与 Schema |

---

## 3. TypeScript 版本与 `tsconfig.base.json` 统一

### 3.1 统一编译基线

根目录建立 `tsconfig.base.json`，集中声明严格模式、模块解析、目标版本与增量构建参数；所有 TS 子包通过 `"extends": "../../tsconfig.base.json"` 继承，只覆写运行环境差异（如前端 `lib: ["DOM"]`、`jsx: "react-jsx"`，服务端 `types: ["node"]`）。

### 3.2 TypeScript 主版本统一（已冻结：TS 7.x，见总纲 D-7）

- 全仓统一升级并锁定至 **TypeScript 7.x**（以当前 `agent-runtime` 已验证的 `7.0.2` 为基准），在根 `package.json`（或统一 catalog）声明单一版本，严禁在工作区并存 `5.x` 与 `7.x` 两个主版本。
- `@glaux/frontend` 升级至 TS 7.x 时，须在 Phase 3 同步完成以下兼容适配与验证：
  - 检查并更新 `tsconfig.app.json` / `tsconfig.node.json` 以适配 TS 7.x 严格选项与弃用项（如 `moduleResolution`、复合工程引用）；
  - `typescript-eslint` 8.x 明确拒绝 TS 7.0 原生编译器；前端静态 Lint 切换为 `oxlint`（`oxlint src && tsc -b --noEmit`），Vite 同步升级至 `^6.4.1` 以满足 Vitest 4 对 `vite/module-runner` 的 peer 要求；
  - 确保 `@cornerstonejs/*`、`openseadragon`、`dockview-react`、`nifti-reader-js` 类型定义在 TS 7.x 下零编译错误。

---

## 4. `@glaux/contracts` 共享契约包设计

### 4.1 定位与硬约束

`@glaux/contracts` 是 TS 侧所有跨进程、跨端协议类型的**单一事实源**。它必须满足以下硬约束：

1. **运行环境无关**：严禁依赖 `react`、`dom`、`fastify` 或 `node:*` 原生模块，确保同时在浏览器（`@glaux/frontend`）与 Node 进程（`@glaux/agent-runtime`、未来 `@glaux/mcp-server`）安全导入。
2. **零业务逻辑**：只包含 TypeScript 类型接口、常量枚举、纯函数型校验器 / 类型守卫（type guard）与协议版本常量；不包含 HTTP 客户端、状态管理或 UI 逻辑。
3. **构建与导出**：通过 `tsc` 编译输出 `dist/`（ESM `.js` + `.d.ts`），在 `package.json` 显式声明 `exports`；工作区消费方以 `"@glaux/contracts": "workspace:*"` 引用，并在 `pnpm -r build` 拓扑排序中自动先于 `apps/*` 构建。

### 4.2 首批迁入契约范围（Phase 3）

首期不追求一次搬空所有类型，优先抽离最容易跨端漂移、且未来 `apps/mcp-server` 必用的 5 组核心契约：

| 模块 | 路径 | 包含内容 |
| --- | --- | --- |
| 视觉对象与标定 | `@glaux/contracts/object` | `ObjectMeta`、`ObjectKind`、`Calibration`、`FrameAxis`、`DataSource` |
| 观测焦点与坐标 | `@glaux/contracts/observation` | `Focus`、`Region`、`CoordinateSpace`（`view` / `pixel` / `physical`）、帧头元信息 |
| 标注与建议态 | `@glaux/contracts/annotation` | `Annotation`、`AnnotationGeometry`（bbox/polygon/mask）、`AnnotationStatus`（`suggested`/`accepted`/`rejected`）、标签与度量结构 |
| 画布控制协议（预留接口） | `@glaux/contracts/canvas` | `CanvasFocusCommand`、`CanvasOverlayEvent`（供 `L3-A` 外部智能体与 `L3-B` 前端画布共享） |
| 会话与 SSE 事件 | `@glaux/contracts/session` | `SessionView`、`SessionListItem`、工具 `details` 联合类型（`glaux.object_opened`、`glaux.file_read` 等）、SSE 事件信封 |

---

## 5. `@glaux/launcher` 零依赖契约

- `apps/launcher/package.json` 声明 `"private": true`、`"type": "module"`，且 `"dependencies"` 字段必须省略或为空对象 `{}`。
- 源码内所有 `import` 仅允许使用 `node:*` 内置模块或同目录相对路径。
- 该约束纳入 CI 自动化门禁（见 [contracts-and-deps.md](contracts-and-deps.md) §4），任何尝试向 `@glaux/launcher` 添加三方运行期依赖的 PR 必须被阻断。

---

## 6. 常用工作区命令

| 场景 | 命令 |
| --- | --- |
| 安装全部依赖（冻结） | `pnpm install --frozen-lockfile` |
| 拓扑顺序全量构建 | `pnpm -r build` |
| 全量类型检查与 Lint | `pnpm -r lint` |
| 全量单元测试 | `pnpm -r test` |
| 单包开发启动 | `pnpm --filter @glaux/frontend dev` / `pnpm --filter @glaux/agent-runtime dev` |
| 给指定包新增依赖 | `pnpm --filter @glaux/frontend add <pkg>` |

---

## 7. 本专题验收检查项

- [x] 根目录 `pnpm-workspace.yaml`、`package.json`、`pnpm-lock.yaml`、`.npmrc`、`tsconfig.base.json` 均就位，子包无残留 `package-lock.json`。
- [x] `@glaux/frontend`、`@glaux/agent-runtime` 与 `@glaux/contracts` 统一使用 TypeScript 7.x，均继承 `tsconfig.base.json`。
- [x] `@glaux/contracts` 落位全部 5 组契约并在前端与运行时完成替换引用，无重复定义的核心对象/标注/会话类型。
- [x] `pnpm install --frozen-lockfile && pnpm -r build && pnpm -r lint && pnpm -r test` 在本机 Windows 全部通过（四平台云端 CI 待推送验证）。
- [x] `@glaux/launcher` 无任何三方 `dependencies`，且 `node apps/launcher/glaux.mjs --help` 可脱离 `node_modules` 独立运行。
