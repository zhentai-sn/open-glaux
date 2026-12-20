#!/usr/bin/env node
/**
 * 构建与平台无关的 Glaux 程序包（SDD 24 §7.5 / SDD 02 D-8）。
 *
 *   node scripts/release/build-package.mjs [--skip-build] [--out dist/release] [--base-url <Release 下载地址前缀>]
 *
 * 产物：glaux-<版本>.tar.gz、glaux-<版本>.zip、SHA256SUMS；给出 --base-url 时另写 latest.json。
 * 归档内部采用与源码一致的 apps/ + packages/ 布局，并在根目录附带 launcher/glaux.mjs 转发垫片兼容 v0.5.1 升级。
 * 前提：已通过 pnpm install 与 uv sync 安装依赖；需要 pnpm、uv、python3（写 zip）与 tar。
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IS_WIN = process.platform === "win32";
const PNPM = IS_WIN ? "pnpm.cmd" : "pnpm";
const LOCAL_UV = join(ROOT, ".tools", "uv", IS_WIN ? "uv.exe" : "uv");
const UV = process.env.UV_BIN || (existsSync(LOCAL_UV) ? LOCAL_UV : "uv");
const PYTHON = IS_WIN ? "python" : "python3";
const TAR = IS_WIN ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : fallback;
};

const VERSION = readFileSync(join(ROOT, "VERSION"), "utf8").trim();
const OUT = resolve(ROOT, option("--out", "dist/release"));
const NAME = `glaux-${VERSION}`;
const STAGE = join(OUT, NAME);

const LOCAL_UV_CACHE = join(ROOT, ".cache", "uv");
const run = (command, commandArgs, cwd = ROOT) =>
  execFileSync(command, commandArgs, {
    cwd,
    stdio: "inherit",
    shell: IS_WIN && command.endsWith(".cmd"),
    env: {
      ...process.env,
      CI: "1",
      ...(!process.env.UV_CACHE_DIR && existsSync(LOCAL_UV_CACHE) ? { UV_CACHE_DIR: LOCAL_UV_CACHE } : {}),
    },
  });

if (!flag("--skip-build")) {
  run(PNPM, ["-r", "build"], ROOT);
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(STAGE, { recursive: true });

const SKIP = new Set(["__pycache__", ".pytest_cache", ".venv", "node_modules", ".DS_Store", "tests"]);
function copy(from, to = from) {
  const source = join(ROOT, from);
  if (!existsSync(source)) throw new Error(`missing ${from}`);
  cpSync(source, join(STAGE, to), {
    recursive: true,
    filter: (path) => !SKIP.has(path.split(/[\\/]/u).at(-1)) && !path.endsWith(".pyc"),
  });
}

for (const file of ["VERSION", "LICENSE", "NOTICE", "README.md", "README.zh-CN.md"]) copy(file);
copy("apps/launcher");
// 兼容转发垫片（SDD 02 D-8）：供 v0.5.1 及旧版安装脚本/glaux update 直接调用 launcher/glaux.mjs。
mkdirSync(join(STAGE, "launcher"), { recursive: true });
writeFileSync(
  join(STAGE, "launcher", "glaux.mjs"),
  '#!/usr/bin/env node\n// Compatibility forwarding shim (SDD 02 D-8) for v0.5.1 glaux update.\nimport "../apps/launcher/glaux.mjs";\n',
);
copy("apps/frontend/dist");

// 生产依赖经 pnpm deploy 以平铺无符号链接模式导出（包含 @glaux/contracts 实体产物），通用于三平台且 Windows 免链接权限解压。
const stageAgent = join(STAGE, "apps", "agent-runtime");
run(PNPM, [
  "--filter", "@glaux/agent-runtime",
  "--config.node-linker=hoisted",
  "--config.bin-links=false",
  "--config.ignore-scripts=true",
  "--prefer-offline",
  "deploy", "--prod", "--legacy",
  stageAgent,
], ROOT);
for (const trim of ["src", "tests", "scripts", "tsconfig.json", "tsconfig.test.json", "CHANGELOG.md"]) {
  rmSync(join(stageAgent, trim), { recursive: true, force: true });
}
// @fastify/send 的测试夹具不是运行依赖；其中 Unicode 目录会让部分 Windows tar 报空路径。
rmSync(join(stageAgent, "node_modules", "@fastify", "send", "test"), { recursive: true, force: true });

for (const path of ["app", "pyproject.toml"]) copy(`apps/backend/${path}`);
for (const path of ["glaux_core", "pyproject.toml"]) copy(`packages/science-core/${path}`);

// 带哈希的第三方依赖清单（--no-emit-workspace 排除本地工作区成员，安装阶段再以 --no-deps 装入 glaux-core 与 glaux-backend）。
run(UV, [
  "export", "--frozen", "--package", "glaux-backend", "--no-dev", "--extra", "video",
  "--no-emit-workspace", "--no-header", "--format", "requirements-txt",
  "-o", join(STAGE, "apps", "backend", "requirements.lock.txt"),
], ROOT);

mkdirSync(join(STAGE, "data", "natural"), { recursive: true });
for (const file of readdirSync(join(ROOT, "data", "natural"))) copy(`data/natural/${file}`);

// 双门禁扫描（SDD 02-D §4.1）：零原生 .node 二进制扩展 + 零符号链接。
const natives = [];
const symlinks = [];
(function scan(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      symlinks.push(relative(STAGE, path));
      continue;
    }
    if (stat.isDirectory()) scan(path);
    else if (entry.endsWith(".node")) natives.push(relative(STAGE, path));
  }
})(STAGE);
if (natives.length) throw new Error(`native addons are not portable:\n${natives.join("\n")}`);
if (symlinks.length) throw new Error(`symlinks are forbidden in release archive:\n${symlinks.join("\n")}`);

const tarball = join(OUT, `${NAME}.tar.gz`);
const zip = join(OUT, `${NAME}.zip`);
run(TAR, ["-czf", tarball, "-C", OUT, NAME]);
run(PYTHON, ["-c", `
import os, sys, zipfile
out, base, name = sys.argv[1], sys.argv[2], sys.argv[3]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for root, _, files in os.walk(os.path.join(base, name)):
        for f in files:
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, base))
`, zip, OUT, NAME]);
rmSync(STAGE, { recursive: true, force: true });

const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const sums = { "tar.gz": sha(tarball), zip: sha(zip) };
writeFileSync(join(OUT, "SHA256SUMS"), `${sums["tar.gz"]}  ${NAME}.tar.gz\n${sums.zip}  ${NAME}.zip\n`);

const baseUrl = option("--base-url");
if (baseUrl) {
  const base = baseUrl.replace(/\/+$/u, "");
  const latest = {
    version: VERSION,
    tag: `v${VERSION}`,
    published_at: new Date().toISOString().slice(0, 10),
    assets: {
      "tar.gz": { url: `${base}/${NAME}.tar.gz`, sha256: sums["tar.gz"] },
      zip: { url: `${base}/${NAME}.zip`, sha256: sums.zip },
    },
  };
  writeFileSync(join(OUT, "latest.json"), `${JSON.stringify(latest, null, 2)}\n`);
}

for (const file of readdirSync(OUT)) {
  console.log(`${file}\t${(statSync(join(OUT, file)).size / 2 ** 20).toFixed(1)} MiB`);
}
