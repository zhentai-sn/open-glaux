# Glaux — 开发编排（SDD 02 单体多包工作区）。
# 前端 Vite(5173) + 后端 FastAPI(8000) + Agent Runtime(8010)。
# 前端经同源代理访问 /api 与 /agent-api（见 apps/frontend/vite.config.ts）。

.PHONY: start stop dev backend frontend agent-runtime install install-python install-node test test-node test-agent-runtime test-frontend test-backend test-science-core test-version check-deps check-literals lint version version-check

## 同时起三个进程（需要 GNU make -j 或三个终端）：
##   make -j3 dev
dev: backend frontend agent-runtime

backend:
	# SDD 08 D-4：开发环境显式开发者模式（内置示例源可见）
	GLAUX_DEV_MODE=$${GLAUX_DEV_MODE:-1} uv run --package glaux-backend uvicorn app.main:app --app-dir apps/backend --reload --port 8000

frontend:
	pnpm --filter @glaux/frontend dev

agent-runtime:
	pnpm --filter @glaux/agent-runtime dev

## 生产运行模式（SDD 24 / SDD 02）：拓扑构建前端、契约与 runtime 后由启动器单端口运行，缺省 http://127.0.0.1:7410/
## 数据写入 GLAUX_HOME（缺省 ~/.glaux），与开发态数据分开。
start:
	pnpm -r build
	node apps/launcher/glaux.mjs start

stop:
	node apps/launcher/glaux.mjs stop

## 依赖安装（双工作区冻结安装）
install: install-python install-node

install-python:
	uv sync --frozen --all-packages --extra dev --extra video

install-node:
	pnpm install --frozen-lockfile

## 校验
test: check-literals check-deps test-version test-node test-backend test-science-core

test-version:
	python3 scripts/test_version_matrix.py

check-deps:
	node scripts/ci/check-workspace-deps.mjs
	node --test scripts/ci/test_workspace_deps.mjs

test-node:
	pnpm -r build
	pnpm -r test

test-agent-runtime:
	pnpm --filter @glaux/contracts build
	pnpm --filter @glaux/agent-runtime test

test-frontend:
	pnpm --filter @glaux/contracts build
	pnpm --filter @glaux/frontend test

test-backend:
	env TMPDIR=/tmp TEMP=/tmp TMP=/tmp uv run --frozen --package glaux-backend pytest apps/backend/tests -q

test-science-core:
	env TMPDIR=/tmp TEMP=/tmp TMP=/tmp uv run --frozen --package glaux-core pytest packages/science-core/tests -q

lint:
	uv run --frozen ruff check apps/backend packages/science-core
	pnpm -r lint

# SDD 10 D-14：核心目录的模态字面量比较必须为零。
check-literals:
	bash scripts/ci/check-modality-literals.sh --strict

version:
	python3 scripts/version_matrix.py

version-check:
	python3 scripts/version_matrix.py --check
