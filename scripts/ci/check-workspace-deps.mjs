#!/usr/bin/env node
/**
 * 跨包依赖方向与工作区禁区门禁（SDD 02-C §5.1）。
 *
 * 检查规则：
 *   DEP-1: apps/* 之间不得通过包依赖或源码相对路径互相导入
 *   DEP-2: packages/* 不得反向依赖任何 apps/*
 *   DEP-3: apps/mcp-server 不得依赖 apps/agent-runtime
 *   DEP-4: packages/contracts 不得依赖 react / fastify / node:* 等框架或宿主模块
 *   DEP-5: packages/science-core 不得依赖 fastapi / uvicorn / LLM SDK
 *   DEP-6: apps/backend 不得直接依赖 LLM SDK、tensorflow 或 torch，且源码零 sys.path 注入
 *   DEP-7: apps/launcher 必须零三方运行依赖，源码非相对导入只允许 node:*
 *   DEP-8: 源码不得通过 ../ 越出本包根目录导入其他包内部文件
 *   ISO-1: models/* 不得进入根 uv workspace 成员列表；子包不得残留独立锁文件
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const LLM_SDKS = ["openai", "anthropic", "google-genai", "google-generativeai", "litellm", "langchain"];
const HEAVY_ML = ["tensorflow", "torch", "torchvision", "torchaudio"];
const CONTRACTS_FORBIDDEN_DEPS = ["react", "react-dom", "fastify", "@fastify/", "@earendil-works/"];

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function listFiles(dir, extensions) {
  const out = [];
  if (!existsSync(dir)) return out;
  (function walk(current) {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (["node_modules", "dist", ".venv", "__pycache__", ".pytest_cache", ".ruff_cache"].includes(entry.name)) {
        continue;
      }
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (extensions.some((ext) => entry.name.endsWith(ext))) out.push(full);
    }
  })(dir);
  return out;
}

function extractImports(source) {
  const specs = [];
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/gu,
    /import\s*\(\s*["']([^"']+)["']\s*\)/gu,
  ];
  for (const re of patterns) {
    for (const match of source.matchAll(re)) {
      specs.push(match[1]);
    }
  }
  return specs;
}

function parsePyprojectDeps(text) {
  const deps = [];
  const block = text.match(/^dependencies\s*=\s*\[([\s\S]*?)^\]/mu);
  if (!block) return deps;
  for (const match of block[1].matchAll(/["']([A-Za-z0-9_.-]+)/gu)) {
    deps.push(match[1].toLowerCase());
  }
  return deps;
}

export function checkWorkspaceDeps(root = DEFAULT_ROOT) {
  const violations = [];
  const fail = (rule, file, detail) => violations.push(`${rule} [${relative(root, file) || "."}]: ${detail}`);

  // ISO-1: 根 pyproject.toml 不得把 models/* 纳入 workspace members
  const rootPy = join(root, "pyproject.toml");
  if (existsSync(rootPy)) {
    const pyText = readFileSync(rootPy, "utf8");
    const membersBlock = pyText.match(/members\s*=\s*\[([\s\S]*?)\]/u);
    if (membersBlock && /["']models\//u.test(membersBlock[1])) {
      fail("ISO-1", rootPy, "models/* must not be included in uv workspace members");
    }
  }

  // 收集 TS apps 与 packages 清单
  const appDirs = existsSync(join(root, "apps"))
    ? readdirSync(join(root, "apps"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];
  const pkgDirs = existsSync(join(root, "packages"))
    ? readdirSync(join(root, "packages"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    : [];

  const appPkgNames = new Map();
  for (const name of appDirs) {
    const pkgFile = join(root, "apps", name, "package.json");
    if (existsSync(pkgFile)) appPkgNames.set(readJson(pkgFile).name, name);
    for (const stale of ["package-lock.json", "uv.lock"]) {
      const stalePath = join(root, "apps", name, stale);
      if (existsSync(stalePath)) fail("ISO-1", stalePath, `stale sub-package lockfile ${stale} is forbidden`);
    }
  }
  for (const name of pkgDirs) {
    for (const stale of ["package-lock.json", "uv.lock"]) {
      const stalePath = join(root, "packages", name, stale);
      if (existsSync(stalePath)) fail("ISO-1", stalePath, `stale sub-package lockfile ${stale} is forbidden`);
    }
  }

  // DEP-1 / DEP-3 / DEP-7: 检查 apps/*/package.json
  for (const name of appDirs) {
    const pkgFile = join(root, "apps", name, "package.json");
    if (!existsSync(pkgFile)) continue;
    const pkg = readJson(pkgFile);
    const runtimeDeps = Object.keys(pkg.dependencies ?? {});
    const allDeps = [
      ...runtimeDeps,
      ...Object.keys(pkg.devDependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
    ];

    if (name === "launcher" && runtimeDeps.length > 0) {
      fail("DEP-7", pkgFile, `apps/launcher must have zero runtime dependencies (found: ${runtimeDeps.join(", ")})`);
    }
    for (const dep of allDeps) {
      if (appPkgNames.has(dep) && appPkgNames.get(dep) !== name) {
        const rule = name === "mcp-server" && dep === "@glaux/agent-runtime" ? "DEP-3" : "DEP-1";
        fail(rule, pkgFile, `app ${name} must not depend on app package ${dep}`);
      }
    }
  }

  // DEP-2 / DEP-4: 检查 packages/*/package.json
  for (const name of pkgDirs) {
    const pkgFile = join(root, "packages", name, "package.json");
    if (!existsSync(pkgFile)) continue;
    const pkg = readJson(pkgFile);
    const allDeps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
    ];
    for (const dep of allDeps) {
      if (appPkgNames.has(dep)) {
        fail("DEP-2", pkgFile, `package ${name} must not depend on app ${dep}`);
      }
      if (name === "contracts" && CONTRACTS_FORBIDDEN_DEPS.some((f) => dep === f || dep.startsWith(f))) {
        fail("DEP-4", pkgFile, `@glaux/contracts must not depend on framework/host package ${dep}`);
      }
    }
  }

  // DEP-4: packages/contracts 源码不得导入 node:* 或框架模块
  for (const file of listFiles(join(root, "packages", "contracts", "src"), [".ts", ".tsx", ".mjs", ".js"])) {
    const source = readFileSync(file, "utf8");
    for (const spec of extractImports(source)) {
      if (spec.startsWith("node:") || CONTRACTS_FORBIDDEN_DEPS.some((f) => spec === f || spec.startsWith(f))) {
        fail("DEP-4", file, `@glaux/contracts source must stay host-agnostic (found import ${spec})`);
      }
    }
  }

  // DEP-7: apps/launcher 源码非相对导入只允许 node:*
  for (const file of listFiles(join(root, "apps", "launcher"), [".mjs", ".js"])) {
    if (file.includes(`${join("apps", "launcher", "tests")}`)) continue;
    const source = readFileSync(file, "utf8");
    for (const spec of extractImports(source)) {
      if (!spec.startsWith(".") && !spec.startsWith("node:")) {
        fail("DEP-7", file, `apps/launcher may only import node:* built-ins (found ${spec})`);
      }
    }
  }

  // DEP-8: apps/*/src 与 packages/*/src 不得通过相对路径越出本包根目录
  for (const [group, names] of [["apps", appDirs], ["packages", pkgDirs]]) {
    for (const name of names) {
      const pkgRoot = resolve(root, group, name);
      const srcDir = join(pkgRoot, "src");
      for (const file of listFiles(srcDir, [".ts", ".tsx", ".mjs", ".js"])) {
        const source = readFileSync(file, "utf8");
        for (const spec of extractImports(source)) {
          if (!spec.startsWith(".")) continue;
          const target = resolve(dirname(file), spec);
          const rel = relative(pkgRoot, target);
          if (rel.startsWith("..")) {
            fail("DEP-8", file, `relative import ${spec} escapes package boundary ${group}/${name}`);
          }
        }
      }
    }
  }

  // DEP-5: packages/science-core 不得依赖 fastapi / uvicorn / LLM SDK
  const scPy = join(root, "packages", "science-core", "pyproject.toml");
  if (existsSync(scPy)) {
    const deps = parsePyprojectDeps(readFileSync(scPy, "utf8"));
    for (const dep of deps) {
      if (["fastapi", "uvicorn", ...LLM_SDKS].includes(dep)) {
        fail("DEP-5", scPy, `glaux-core must remain headless without HTTP/LLM SDK (found ${dep})`);
      }
    }
  }

  // DEP-6: apps/backend 不得直接依赖 LLM SDK、tensorflow 或 torch，且源码零 sys.path 注入
  const bePy = join(root, "apps", "backend", "pyproject.toml");
  if (existsSync(bePy)) {
    const deps = parsePyprojectDeps(readFileSync(bePy, "utf8"));
    for (const dep of deps) {
      if ([...LLM_SDKS, ...HEAVY_ML].includes(dep)) {
        fail("DEP-6", bePy, `glaux-backend must not directly depend on ${dep}`);
      }
    }
  }
  for (const file of listFiles(join(root, "apps", "backend", "app"), [".py"])) {
    const source = readFileSync(file, "utf8");
    if (/\bsys\.path\.(?:insert|append)\s*\(/u.test(source)) {
      fail("DEP-6", file, "runtime sys.path injection is forbidden (use uv workspace dependency)");
    }
  }

  return violations;
}

if (resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1] ?? "")) {
  const rootArg = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_ROOT;
  const violations = checkWorkspaceDeps(rootArg);
  if (violations.length > 0) {
    console.error(`workspace-deps gate failed (${violations.length} violation(s)):`);
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log("workspace-deps: ok");
}
