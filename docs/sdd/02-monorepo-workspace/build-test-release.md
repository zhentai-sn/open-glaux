---
kind: living
status: ready
title: 公共工程规范 02-D · 构建、测试、CI、版本矩阵与四平台分发联动
---

# 构建、测试、CI、版本矩阵与四平台分发联动

> 所属规范：[公共工程规范 02 · 单体多包工作区治理](README.md) · 状态：`ready`

---

## 1. 根 `Makefile` 统一编排契约

迁移后根 `Makefile` 仍作为全仓统一开发入口，但底层命令全部收敛到工作区命令（消除零散 `cd <dir> && npm ...`）：

| 目标 | 迁移后行为 |
| --- | --- |
| `make install` | `pnpm install --frozen-lockfile` + `uv sync --frozen --all-packages --extra dev --extra video` |
| `make dev` | 并行拉起 `backend`（`uv run --package glaux-backend uvicorn ...`）、`frontend`（`pnpm --filter @glaux/frontend dev`）、`agent-runtime`（`pnpm --filter @glaux/agent-runtime dev`） |
| `make start` | `pnpm -r build` + `node apps/launcher/glaux.mjs start` |
| `make stop` | `node apps/launcher/glaux.mjs stop` |
| `make test` | `check-literals` + `check-deps` + `test-version` + `pnpm -r test` + `uv run` 双 Python 包 `pytest` |
| `make lint` | `uv run --frozen ruff check apps/backend packages/science-core` + `pnpm -r lint` |
| `make check-deps` | `node scripts/ci/check-workspace-deps.mjs` |
| `make version` / `make version-check` | `python3 scripts/version_matrix.py [--check]` |

---

## 2. 版本矩阵与 SDD 01 联动

目录迁移与单锁文件化会直接影响 [SDD 01](../01-version-release-governance.md) 的事实源路径与锁文件校验方式，必须在 Phase 4 同步更新 `scripts/version_matrix.py`、`scripts/test_version_matrix.py` 与 `docs/sdd/01-version-release-governance.md`：

### 2.1 事实源路径更新

- `product` → `/VERSION`
- `frontend` → `/apps/frontend/package.json`
- `backend` → `/apps/backend/pyproject.toml`
- `agent-runtime` → `/apps/agent-runtime/package.json`
- `science-core` → `/packages/science-core/pyproject.toml`

输出矩阵的五个范围键名保持不变，避免破坏既有发布脚本与根 `CHANGELOG.md` 矩阵格式。

### 2.2 锁文件一致性校验变化

| 侧别 | 迁移前校验 | 迁移后校验 |
| --- | --- | --- |
| **Python** | 分别读取 `backend/uv.lock` 与 `science-core/uv.lock` | 读取**唯一根 `uv.lock`**，分别校验 `glaux-backend` 与 `glaux-core` 的包版本与各自 `pyproject.toml` 一致，且断言子包目录不存在残留 `uv.lock` |
| **Node / TS** | 分别读取两个 `package-lock.json` 的根 `version` | 读取**唯一根 `pnpm-lock.yaml`**，校验 `importers` 下已登记 `apps/frontend`、`apps/agent-runtime`、`packages/contracts`，且断言子包目录不存在残留 `package-lock.json` |

> 说明：`pnpm-lock.yaml` 仅记录各 importer 的依赖关系，不镜像工作区成员自身的 `version` 字段；因此 TS 侧版本事实源严格由各组件 `package.json` 唯一承担，锁文件校验负责防止成员漏同步或回退到 `npm` 锁文件（同步修订 SDD 01 §4、§9 与 D-7）。

---

## 3. GitHub Actions 四平台 CI 规范

`.github/workflows/ci.yml` 与 `.github/workflows/release.yml` 保持四平台覆盖（`ubuntu-22.04`、`macos-14`、`macos-15-intel`、`windows-2022`），工具链步骤统一更新为：

1. `pnpm/action-setup`：不重复硬编码版本，自动读取根 `package.json` 的 `packageManager` 字段。
2. `actions/setup-node@v7`：`node-version: "24"`，`cache: pnpm`。
3. `astral-sh/setup-uv@v7`：`enable-cache: true`，`cache-dependency-glob: uv.lock`。
4. 依赖安装：`pnpm install --frozen-lockfile` + `uv sync --frozen --all-packages --extra dev --extra video`。
5. 门禁顺序：
   - `bash scripts/ci/check-modality-literals.sh --strict`
   - `node scripts/ci/check-workspace-deps.mjs`
   - `python scripts/test_version_matrix.py`
   - `pnpm -r build`（验证拓扑构建含 `@glaux/contracts`）
   - `pnpm -r test` + `uv run --frozen --package glaux-backend pytest apps/backend/tests -q` + `uv run --frozen --package glaux-core pytest packages/science-core/tests -q`
   - `pnpm -r lint` + `uv run --frozen ruff check apps/backend packages/science-core`

---

## 4. 四平台便携发行包与升级兼容（SDD 24 联动）

### 4.1 `pnpm` 发布包零符号链接打包规约

`pnpm` 默认通过符号链接组织 `node_modules`，但 Windows 用户在未开启开发者模式/管理员权限时解压含符号链接的 `.zip` 会失败。因此 `scripts/release/build-package.mjs` 必须遵循以下契约：

1. 顶部先按拓扑顺序执行 `pnpm -r build`（确保 `@glaux/contracts`、`@glaux/frontend`、`@glaux/agent-runtime` 产物就绪）。
2. 使用 `pnpm --filter @glaux/agent-runtime deploy --prod` 配合平铺/去符号链接配置（如 `node-linker=hoisted`、`bin-links=false`、`ignore-scripts=true`）将 `agent-runtime` 及其生产依赖（含编译后的 `@glaux/contracts` 实体文件）部署到暂存区。
3. **新增发布前双门禁扫描**：在打 `.tar.gz` 与 `.zip` 前递归扫描整个暂存目录，同时断言：
   - 零 `.node` 原生二进制扩展（保持三平台一份 JS 运行时）；
   - 零符号链接（`lstatSync(p).isSymbolicLink()` 命中数为 `0`）。
   任一不满足直接失败退出。

### 4.2 Python 发行依赖安装规约

- `build-package.mjs` 执行 [python-workspace.md](python-workspace.md) §5 的 `uv export --frozen --package glaux-backend --no-dev --extra video --no-emit-workspace` 生成带哈希校验的 `requirements.lock.txt`。
- `apps/launcher/glaux.mjs` 在 `install` 阶段先以 `--require-hashes` 安装第三方依赖，再以 `--no-deps --no-build-isolation` 将随包携带的 `science-core` 与 `backend` 安装到目标版本 `.venv` 中，确保 `glaux_core` 无需 `sys.path` 注入即可标准导入。

### 4.3 发布归档内部目录形态与 `v0.5.1` 升级兼容（已冻结：见总纲 D-8）

发布归档 `glaux-<version>.tar.gz/.zip` 内部**全面同步采用 `apps/` + `packages/` 目录结构**，使源码态与安装态使用完全一致的路径模型，并在归档根目录保留薄转发垫片兼容旧版升级：

```text
glaux-<version>/
├── VERSION / LICENSE / NOTICE / README*.md
├── launcher/
│   └── glaux.mjs                  # 兼容转发垫片：透传导入 ../apps/launcher/glaux.mjs（供 v0.5.1 glaux update 调用）
├── apps/
│   ├── launcher/                  # 实际启停器与 Windows 桌面脚本（glaux.mjs、windows/*）
│   ├── frontend/dist/             # 前端生产静态产物
│   ├── agent-runtime/             # dist/、skills/、agents/、package.json、无符号链接 node_modules/（含 @glaux/contracts 实体）
│   └── backend/                   # app/、pyproject.toml、requirements.lock.txt
├── packages/
│   └── science-core/              # glaux_core/、pyproject.toml
└── data/natural/                  # 随包示例数据
```

兼容与路径契约：

1. **源码态与安装态统一路径**：`apps/launcher/glaux.mjs` 统一按 `apps/frontend/dist`、`apps/agent-runtime/dist/index.js`、`apps/backend`、`packages/science-core` 解析目录；Python 虚拟环境统一探测 `<ROOT>/.venv`（优先，涵盖源码态 `uv` workspace 与安装态新建 `.venv`）。
2. **`v0.5.1` 升级垫片**：归档内保留极简 `launcher/glaux.mjs`（仅一行 `import "../apps/launcher/glaux.mjs";`，确保 `import.meta.url` 解析到的包根目录在 `apps/launcher/glaux.mjs` 内部恒为 `resolve(dirname(fileURLToPath(import.meta.url)), "../..")`，无论通过哪条入口启动都指向同一个 `<ROOT>`）。
3. **新版安装器切换主入口**：`scripts/release/install.sh`、`scripts/release/install.ps1`、`scripts/release/build-windows.ps1`、`apps/launcher/windows/desktop.ps1` 与 `scripts/release/smoke.mjs` 同步指向 `apps/launcher/glaux.mjs`；同时在冒烟测试中显式增加一条兼容用例——直接执行 `node <installed>/launcher/glaux.mjs version`（验证垫片对 `v0.5.1` 升级路径可用）。

---

## 5. 全仓受影响脚本与配置迁移清单

执行迁移前必须逐项核对以下文件，确保无遗漏硬编码旧路径：

| 类别 | 文件路径 | 迁移要点 |
| --- | --- | --- |
| 编排入口 | `Makefile` | 全面改为 `pnpm` / `uv` 工作区命令与 `apps/launcher/glaux.mjs` |
| 版本治理 | `scripts/version_matrix.py`、`scripts/test_version_matrix.py` | 更新 5 个事实源路径与根 `uv.lock` / `pnpm-lock.yaml` 校验 |
| CI 门禁 | `scripts/ci/check-modality-literals.sh`、`scripts/ci/check-workspace-deps.mjs` | 更新扫描路径；新增跨包依赖方向与禁区门禁 |
| CI 工作流 | `.github/workflows/ci.yml`、`.github/workflows/release.yml` | 切 `pnpm/action-setup`、`cache: pnpm`、根 `uv.lock` 缓存与新命令 |
| 发布打包与安装器 | `scripts/release/build-package.mjs`、`scripts/release/install.sh`、`scripts/release/install.ps1`、`scripts/release/build-windows.ps1`、`scripts/release/smoke.mjs` | 归档统一采用 `apps/` + `packages/` 并写入 `launcher/glaux.mjs` 转发垫片；`pnpm deploy` 零符号链接扫描；`uv export --no-emit-workspace`；安装器与冒烟脚本切主入口并验证垫片兼容 |
| 启动器 | `apps/launcher/glaux.mjs`、`apps/launcher/windows/desktop.ps1` | 统一按 `apps/*` + `packages/*` + 根 `.venv` 解析路径；安装 `glaux-core` + `glaux-backend` 本地包 |
| 本地联调脚本 | `scripts/dev/*`、`scripts/dev/README.md` | 更新 `backend` / `agent-runtime` 目录与工作区启动命令 |
| 活文档 | `docs/architecture.zh-CN.md`、`docs/sdd/01-version-release-governance.md`、`docs/runbooks/*`、`AGENTS.md` | 同步更新目录树、命令、事实源路径与约束说明 |

---

## 6. 本专题验收检查项

- [ ] `make install`、`make test`、`make lint`、`make start`、`make stop`、`make version-check` 在全新克隆目录中全部通过。
- [ ] `scripts/test_version_matrix.py` 通过，且修改任一组件版本号未同步锁文件或残留子包锁文件时能稳定报错。
- [ ] `.github/workflows/ci.yml` 在 Linux / macOS ARM / macOS Intel / Windows 四平台全绿。
- [ ] `node scripts/release/build-package.mjs` 构建产物通过零符号链接与零 `.node` 扩展校验。
- [ ] `scripts/release/smoke.mjs` 在 Linux / macOS / Windows 完成安装、健康检查与升级路径冒烟，且不破坏 `v0.5.1` 的 `glaux update` 兼容入口。
