import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkWorkspaceDeps } from "./check-workspace-deps.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function makeFixture(mutate = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), "glaux-deps-"));
  for (const rel of [
    "apps/frontend/src",
    "apps/agent-runtime/src",
    "apps/launcher",
    "apps/backend/app",
    "packages/contracts/src",
    "packages/science-core",
  ]) {
    mkdirSync(join(dir, rel), { recursive: true });
  }
  writeFileSync(join(dir, "pyproject.toml"), '[tool.uv.workspace]\nmembers = ["apps/backend", "packages/science-core"]\n');
  writeFileSync(join(dir, "apps/frontend/package.json"), JSON.stringify({ name: "@glaux/frontend", dependencies: { "@glaux/contracts": "workspace:*" } }));
  writeFileSync(join(dir, "apps/agent-runtime/package.json"), JSON.stringify({ name: "@glaux/agent-runtime", dependencies: { "@glaux/contracts": "workspace:*" } }));
  writeFileSync(join(dir, "apps/launcher/package.json"), JSON.stringify({ name: "@glaux/launcher", dependencies: {} }));
  writeFileSync(join(dir, "apps/launcher/glaux.mjs"), 'import { join } from "node:path";\nexport const x = join("a", "b");\n');
  writeFileSync(join(dir, "packages/contracts/package.json"), JSON.stringify({ name: "@glaux/contracts", dependencies: {} }));
  writeFileSync(join(dir, "packages/contracts/src/index.ts"), 'export type Kind = "image";\n');
  writeFileSync(join(dir, "apps/backend/pyproject.toml"), '[project]\nname = "glaux-backend"\ndependencies = ["glaux-core", "fastapi"]\n');
  writeFileSync(join(dir, "packages/science-core/pyproject.toml"), '[project]\nname = "glaux-core"\ndependencies = ["numpy"]\n');
  mutate(dir);
  return dir;
}

test("repository passes workspace dependency gate", () => {
  assert.deepEqual(checkWorkspaceDeps(REPO_ROOT), []);
});

test("blocks cross-app dependency (DEP-1) and relative escape (DEP-8)", () => {
  const dir = makeFixture((root) => {
    writeFileSync(join(root, "apps/frontend/package.json"), JSON.stringify({ name: "@glaux/frontend", dependencies: { "@glaux/agent-runtime": "workspace:*" } }));
    writeFileSync(join(root, "apps/frontend/src/bad.ts"), 'import "../../agent-runtime/src/contracts.js";\n');
  });
  try {
    const violations = checkWorkspaceDeps(dir);
    assert.ok(violations.some((v) => v.startsWith("DEP-1")));
    assert.ok(violations.some((v) => v.startsWith("DEP-8")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("blocks launcher third-party dependency (DEP-7) and backend sys.path injection (DEP-6)", () => {
  const dir = makeFixture((root) => {
    writeFileSync(join(root, "apps/launcher/package.json"), JSON.stringify({ name: "@glaux/launcher", dependencies: { chalk: "^5.0.0" } }));
    writeFileSync(join(root, "apps/backend/app/config.py"), "import sys\nsys.path.insert(0, 'x')\n");
  });
  try {
    const violations = checkWorkspaceDeps(dir);
    assert.ok(violations.some((v) => v.startsWith("DEP-7")));
    assert.ok(violations.some((v) => v.startsWith("DEP-6")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("blocks models/* in uv workspace and stale sub-package lockfile (ISO-1)", () => {
  const dir = makeFixture((root) => {
    writeFileSync(join(root, "pyproject.toml"), '[tool.uv.workspace]\nmembers = ["apps/backend", "models/hc_seg"]\n');
    writeFileSync(join(root, "apps/frontend/package-lock.json"), "{}");
  });
  try {
    const violations = checkWorkspaceDeps(dir);
    assert.ok(violations.some((v) => v.startsWith("ISO-1") && v.includes("models/*")));
    assert.ok(violations.some((v) => v.startsWith("ISO-1") && v.includes("package-lock.json")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
