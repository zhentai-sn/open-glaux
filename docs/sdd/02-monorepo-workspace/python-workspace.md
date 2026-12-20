---
kind: living
status: implemented
title: 公共工程规范 02-A · Python uv Workspace 契约
---

# Python `uv` Workspace 契约

> 所属规范：[公共工程规范 02 · 单体多包工作区治理](README.md) · 状态：`implemented`

---

## 1. 解决的问题

当前仓库的 Python 工程存在四处结构债：

1. `backend/` 与 `science-core/` 各自维护独立的 `.venv/` 与 `uv.lock`，缺少统一依赖解析。
2. `backend/pyproject.toml` 未声明对 `glaux-core` 的包依赖，而是由 `backend/app/config.py` 在运行期通过 `sys.path.insert(0, ...)` 硬塞 `science-core` 源码路径。
3. 路径层级写死为 `Path(__file__).resolve().parents[2]`，目录迁移到 `apps/backend/` 后会静默指向错误目录。
4. `science-core/` 未统一接入 `ruff` 静态检查基线。

---

## 2. 根 Workspace 配置契约

在仓库根目录新增 `/pyproject.toml` 与 `/uv.lock`（并删除子包内原有的独立 `uv.lock`）：

```toml
[tool.uv.workspace]
members = [
    "apps/backend",
    "packages/science-core",
]
exclude = [
    "models/*",
]

[tool.uv]
default-groups = ["dev"]
```

### 2.1 Python 版本基线

- 根工作区开发环境固定使用 **Python 3.12**（与 `.github/workflows/ci.yml` 及 SDD 24 发行运行时对齐），在根目录提供 `.python-version`（内容 `3.12`）。
- `packages/science-core/pyproject.toml` 保持 `requires-python = ">=3.11"`（兼容独立引用），`apps/backend/pyproject.toml` 保持 `requires-python = ">=3.12"`。

### 2.2 `apps/backend/pyproject.toml` 显式依赖声明

`glaux-backend` 正式将 `glaux-core` 纳入运行期依赖，并通过 `[tool.uv.sources]` 绑定到本地工作区成员：

```toml
[project]
name = "glaux-backend"
requires-python = ">=3.12"
dependencies = [
    "glaux-core",
    "fastapi>=0.110",
    # ...其余既有依赖不变
]

[tool.uv.sources]
glaux-core = { workspace = true }
```

- `apps/backend` 的可选依赖组 `[project.optional-dependencies]` 保持 `video` 与 `dev` 命名不变，确保既有命令与安装文档平滑迁移。
- `packages/science-core` 的 `carosegdeep`（`tensorflow`）等重型可选依赖**不得**被 `apps/backend` 默认启用。

---

## 3. 移除 `sys.path` 注入与仓库根定位规则

### 3.1 禁止 `sys.path` 源码注入

- 彻底删除 `apps/backend/app/config.py` 中对 `_SCIENCE_CORE` / `GLAUX_SCIENCE_CORE` 的 `sys.path.insert(0, ...)` 逻辑。
- `glaux_core` 必须作为标准已安装包从虚拟环境 `site-packages`（开发态 editable 安装）加载；其版本号 `glaux_core.__version__` 经 `importlib.metadata.version("glaux-core")` 读取，满足 SDD 01 §7 R8（不伪造版本）。

### 3.2 `REPO_ROOT` 防断链定位

迁移后 `config.py` 路径从 `backend/app/config.py` 变为 `apps/backend/app/config.py`，层级深度发生变化。严禁继续硬编码固定 `parents[N]` 索引，改为向上查找标志文件（`VERSION`）并在安装版归档下兼容回退：

- 从当前文件所在目录逐级向上查找包含 `VERSION` 的目录作为 `PACKAGE_ROOT` / `REPO_ROOT`；
- 明确区分**开发态仓库根**（用于定位内置 `data/ct`、`data/wsi`、`data/natural`）与**用户数据根**（`GLAUX_DATASETS_ROOT`、`GLAUX_MODELS_ROOT`、`GLAUX_ATLAS_ROOT`、`GLAUX_ANNOTATIONS_ROOT`），环境变量覆盖语义保持不变。

---

## 4. 虚拟环境与重模型硬隔离边界

| 区域 | 环境归属 | 允许依赖 | 禁止事项 |
| --- | --- | --- | --- |
| 根 `uv` Workspace（`apps/backend` + `packages/science-core`） | 仓库根 `.venv/`（单一开发虚拟环境） | FastAPI、NumPy、Pillow、Nibabel、OpenSlide、LanceDB、PyAV（可选） | **严禁**直接依赖 `tensorflow`、`torch`、`torchvision` 等重型深度学习框架 |
| `models/*`（如 `models/hc_seg`、外部 `caroSegDeep`、`totalseg`、`wsi_seg`） | 各自独立子 venv（如 `.venv-csd`、`.venv-hc`、`.venv-ts`、`.venv-wsi`） | 各自算法所需的特定版本 PyTorch / TensorFlow / Python | **严禁**加入根 `[tool.uv.workspace]`；只能由主进程经 `subprocess` 隔离调用 |
| 可选模型包（SDD 25 / SDD 26 `packs`） | `GLAUX_MODELS_ROOT/packs/<pack-id>/.venv` | 按需安装的深度估计 / 开集检测推理依赖 | **严禁**污染主进程 `.venv` 或写入根 `uv.lock` |

---

## 5. 发布态锁文件导出（`uv export`）规约

启用 `uv` workspace 后，`uv export --format requirements-txt` 默认会输出本地工作区成员的可编辑路径引用（无 PyPI 哈希），直接交给 `uv pip install --require-hashes` 会报错。

发布构建脚本（`scripts/release/build-package.mjs`）必须按以下两步拆分：

1. **导出第三方哈希锁定清单**：
   ```bash
   uv export --frozen --package glaux-backend --no-dev --extra video \
     --no-emit-workspace --no-header --format requirements-txt \
     -o <stage>/apps/backend/requirements.lock.txt
   ```
   （`--no-emit-workspace` 会排除 `glaux-backend` 与 `glaux-core` 自身，仅保留带 `--hash=sha256:...` 的全部第三方传递依赖，包括 `glaux-core` 的运行期依赖 `numpy`、`Pillow`、`pandas`。）
2. **安装阶段分两步落 venv**（在 `apps/launcher/glaux.mjs` 的 `install` 流程中执行）：
   - 先执行 `uv pip install --python <venv> --require-hashes -r apps/backend/requirements.lock.txt` 安装全部第三方校验依赖；
   - 再执行 `uv pip install --python <venv> --no-deps --no-build-isolation packages/science-core apps/backend`，把随包携带的 `glaux-core` 与 `glaux-backend` 注册到 venv（使 `import glaux_core`、`importlib.metadata` 与 `uvicorn app.main:app` 全部标准可用，无需 `sys.path` 注入）。

---

## 6. 代码质量与开发命令

- **安装同步**：`uv sync --frozen --all-packages --extra dev --extra video`（或按包 `uv sync --frozen --package glaux-backend --extra dev --extra video`）。
- **单包测试**：
  - `uv run --frozen --package glaux-backend pytest apps/backend/tests -q`
  - `uv run --frozen --package glaux-core pytest packages/science-core/tests -q`
- **Lint 基线**：在根 `pyproject.toml` 统一配置 `[tool.ruff]`（`line-length = 100`，`target-version = "py312"`），同时覆盖 `apps/backend` 与 `packages/science-core`（迁移前需为 `science-core` 清理一次 ruff 基线告警）。

---

## 7. 本专题验收检查项

- [x] 根目录仅存一份 `uv.lock`，`apps/backend/` 与 `packages/science-core/` 无残留 `uv.lock` 或独立 `.venv/`。
- [x] `apps/backend/app/config.py` 不再包含 `sys.path` 修改代码；在任意工作目录运行 `uv run python -c "import glaux_core; print(glaux_core.__version__)"` 返回正确 SemVer。
- [x] `uv export --frozen --package glaux-backend --no-dev --extra video --no-emit-workspace` 生成的清单不含 `-e` 或本地相对路径，且可被 `uv pip install --require-hashes` 无报错消费。
- [x] `uv run --frozen ruff check apps/backend packages/science-core` 与两组 `pytest` 全部通过。
