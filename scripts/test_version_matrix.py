from __future__ import annotations

import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

from version_matrix import SEMVER, VersionMatrixError, load_version_matrix, main


class VersionMatrixTests(unittest.TestCase):
    def _fixture(self, root: Path, version: str = "0.1.0") -> None:
        for rel in (
            "apps/frontend",
            "apps/backend",
            "apps/agent-runtime",
            "packages/science-core",
            "packages/contracts",
        ):
            (root / rel).mkdir(parents=True)
        (root / "VERSION").write_text(f"{version}\n", encoding="utf-8")
        package = json.dumps({"version": version})
        (root / "apps/frontend/package.json").write_text(package, encoding="utf-8")
        (root / "apps/agent-runtime/package.json").write_text(package, encoding="utf-8")
        pyproject = f'[project]\nname = "fixture"\nversion = "{version}"\n'
        (root / "apps/backend/pyproject.toml").write_text(pyproject, encoding="utf-8")
        (root / "packages/science-core/pyproject.toml").write_text(pyproject, encoding="utf-8")
        (root / "uv.lock").write_text(
            f'[[package]]\nname = "glaux-backend"\nversion = "{version}"\n\n'
            f'[[package]]\nname = "glaux-core"\nversion = "{version}"\n',
            encoding="utf-8",
        )
        (root / "pnpm-lock.yaml").write_text(
            "lockfileVersion: '9.0'\n\nimporters:\n"
            "  apps/frontend:\n"
            "    dependencies: {}\n"
            "  apps/agent-runtime:\n"
            "    dependencies: {}\n"
            "  packages/contracts:\n"
            "    dependencies: {}\n",
            encoding="utf-8",
        )

    def test_repository_matrix_has_all_scopes_and_valid_versions(self) -> None:
        root = Path(__file__).resolve().parents[1]
        matrix = load_version_matrix(root)
        self.assertEqual(
            set(matrix), {"product", "frontend", "backend", "agent-runtime", "science-core"}
        )
        self.assertTrue(all(SEMVER.fullmatch(version) for version in matrix.values()))

    def test_accepts_semver_prerelease_and_build_metadata(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self._fixture(root, "1.2.3-rc.1+build.7")
            self.assertEqual(set(load_version_matrix(root).values()), {"1.2.3-rc.1+build.7"})

    def test_rejects_invalid_semver_with_scope_and_path(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self._fixture(root)
            (root / "apps/frontend/package.json").write_text('{"version":"v0.1"}', encoding="utf-8")
            with self.assertRaisesRegex(VersionMatrixError, r"frontend: invalid SemVer.*package.json"):
                load_version_matrix(root)

    def test_missing_version_field_returns_nonzero(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self._fixture(root)
            (root / "apps/backend/pyproject.toml").write_text(
                '[project]\nname="fixture"\n', encoding="utf-8"
            )
            with redirect_stderr(io.StringIO()):
                self.assertEqual(main(["--check", "--root", str(root)]), 1)

    def test_rejects_generated_uv_lock_version_drift(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self._fixture(root)
            (root / "uv.lock").write_text(
                '[[package]]\nname = "glaux-backend"\nversion = "0.1.1"\n\n'
                '[[package]]\nname = "glaux-core"\nversion = "0.1.0"\n',
                encoding="utf-8",
            )
            with self.assertRaisesRegex(
                VersionMatrixError, r"backend: generated lock version.*does not match"
            ):
                load_version_matrix(root)

    def test_rejects_missing_pnpm_importer_and_stale_lockfile(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self._fixture(root)
            (root / "pnpm-lock.yaml").write_text(
                "lockfileVersion: '9.0'\nimporters:\n  apps/frontend:\n", encoding="utf-8"
            )
            with self.assertRaisesRegex(VersionMatrixError, r"apps/agent-runtime.*not registered"):
                load_version_matrix(root)

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self._fixture(root)
            (root / "apps/frontend/package-lock.json").write_text("{}", encoding="utf-8")
            with self.assertRaisesRegex(VersionMatrixError, r"stale sub-package lockfile"):
                load_version_matrix(root)


if __name__ == "__main__":
    unittest.main()
