#!/usr/bin/env python3
"""读取并校验 Glaux 整体与组件版本事实源（SDD 01 / SDD 02）。"""

from __future__ import annotations

import argparse
import json
import re
import sys
import tomllib
from collections.abc import Callable
from pathlib import Path

SEMVER = re.compile(
    r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)"
    r"(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)"
    r"(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?"
    r"(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$"
)
REPOSITORY_ROOT = Path(__file__).resolve().parents[1]

PNPM_REQUIRED_IMPORTERS: tuple[str, ...] = (
    "apps/frontend",
    "apps/agent-runtime",
    "packages/contracts",
)
STALE_LOCKFILES: tuple[str, ...] = (
    "apps/frontend/package-lock.json",
    "apps/agent-runtime/package-lock.json",
    "apps/backend/uv.lock",
    "packages/science-core/uv.lock",
)


class VersionMatrixError(ValueError):
    """版本事实源缺失或不合法。"""


def _read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8").strip()


def _read_json_version(path: Path) -> str:
    data = json.loads(path.read_text(encoding="utf-8"))
    value = data.get("version")
    if not isinstance(value, str):
        raise ValueError("missing string field 'version'")
    return value


def _read_pyproject_version(path: Path) -> str:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
    project = data.get("project")
    if not isinstance(project, dict) or not isinstance(project.get("version"), str):
        raise ValueError("missing string field 'project.version'")
    return project["version"]


def _read_uv_lock_version(path: Path, package_name: str) -> str:
    data = tomllib.loads(path.read_text(encoding="utf-8"))
    packages = data.get("package")
    if not isinstance(packages, list):
        raise ValueError("missing package list")
    versions = [
        item.get("version")
        for item in packages
        if isinstance(item, dict) and item.get("name") == package_name
    ]
    if len(versions) != 1 or not isinstance(versions[0], str):
        raise ValueError(f"expected one generated version for {package_name!r}")
    return versions[0]


def _check_pnpm_lock_importers(path: Path, required: tuple[str, ...]) -> None:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as error:
        raise VersionMatrixError(f"pnpm lock: cannot read {path}: {error}") from error
    if not re.search(r"^importers:\s*$", text, re.M):
        raise VersionMatrixError(f"pnpm lock: missing 'importers:' section in {path}")
    for importer in required:
        pattern = rf"^  ['\"]?{re.escape(importer)}['\"]?:\s*$"
        if not re.search(pattern, text, re.M):
            raise VersionMatrixError(
                f"pnpm lock: workspace importer {importer!r} is not registered in {path}"
            )


def _read_version(scope: str, path: Path, reader: Callable[[Path], str]) -> str:
    try:
        version = reader(path)
    except (OSError, ValueError) as error:
        raise VersionMatrixError(f"{scope}: cannot read {path}: {error}") from error
    if not SEMVER.fullmatch(version):
        raise VersionMatrixError(f"{scope}: invalid SemVer {version!r} in {path}")
    return version


def load_version_matrix(root: Path = REPOSITORY_ROOT) -> dict[str, str]:
    sources: tuple[tuple[str, Path, Callable[[Path], str]], ...] = (
        ("product", root / "VERSION", _read_text),
        ("frontend", root / "apps/frontend/package.json", _read_json_version),
        ("backend", root / "apps/backend/pyproject.toml", _read_pyproject_version),
        ("agent-runtime", root / "apps/agent-runtime/package.json", _read_json_version),
        ("science-core", root / "packages/science-core/pyproject.toml", _read_pyproject_version),
    )
    matrix = {scope: _read_version(scope, path, reader) for scope, path, reader in sources}

    for stale in STALE_LOCKFILES:
        stale_path = root / stale
        if stale_path.exists():
            raise VersionMatrixError(f"stale sub-package lockfile must be removed: {stale_path}")

    root_uv_lock = root / "uv.lock"
    for scope, package_name in (("backend", "glaux-backend"), ("science-core", "glaux-core")):
        replica = _read_version(
            f"{scope} lock",
            root_uv_lock,
            lambda path, name=package_name: _read_uv_lock_version(path, name),
        )
        if replica != matrix[scope]:
            raise VersionMatrixError(
                f"{scope}: generated lock version {replica!r} in {root_uv_lock} "
                f"does not match source version {matrix[scope]!r}"
            )

    _check_pnpm_lock_importers(root / "pnpm-lock.yaml", PNPM_REQUIRED_IMPORTERS)
    return matrix


def format_version_matrix(matrix: dict[str, str]) -> str:
    width = max(len(scope) for scope in matrix)
    return "\n".join(f"{scope:<{width}}  {version}" for scope, version in matrix.items())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="只报告校验结果")
    parser.add_argument("--root", type=Path, default=REPOSITORY_ROOT, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        matrix = load_version_matrix(args.root.resolve())
    except VersionMatrixError as error:
        print(f"version-check: {error}", file=sys.stderr)
        return 1

    if args.check:
        print("version-check: ok")
    else:
        print(format_version_matrix(matrix))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
