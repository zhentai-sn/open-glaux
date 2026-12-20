import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const LAUNCHER_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = resolve(LAUNCHER_DIR, "../..");

test("glaux.mjs --help exits zero without third-party dependencies", () => {
  const result = spawnSync(process.execPath, [join(LAUNCHER_DIR, "glaux.mjs"), "--help"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /glaux/i);
});

test("glaux.mjs version matches root VERSION", () => {
  const expected = readFileSync(join(REPO_ROOT, "VERSION"), "utf8").trim();
  const result = spawnSync(process.execPath, [join(LAUNCHER_DIR, "glaux.mjs"), "version"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), expected);
});
