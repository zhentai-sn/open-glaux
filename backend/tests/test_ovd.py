"""SDD 26：开集检测的词表规则、常驻 worker 协议、端点与降级分支。"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app import config
from app.packs import ovd_client, ovd_worker
from app.packs import registry as reg
from app.routers import packs as packs_mod
from app.routers.loopback import require_loopback

# --- worker 纯函数 ----------------------------------------------------------


def test_lru_cache_evicts_least_recently_used() -> None:
    cache = ovd_worker._LruCache(size=2)
    cache.put(("a",), "A")
    cache.put(("b",), "B")
    assert cache.get(("a",)) == "A"  # a 变成最近使用
    cache.put(("c",), "C")
    assert cache.get(("b",)) is None  # b 被淘汰
    assert cache.get(("a",)) == "A"
    assert cache.get(("c",)) == "C"


def test_lru_cache_miss_returns_none() -> None:
    assert ovd_worker._LruCache().get(("nope",)) is None


def test_line_width_scales_with_image() -> None:
    small = ovd_worker._line_width((640, 480))
    large = ovd_worker._line_width((4000, 3000))
    assert small >= 2
    assert large > small


# --- 客户端 ----------------------------------------------------------------


_FAKE_WORKER = '''
import json
import sys
print(json.dumps({"hello": True, "load_s": 0.0}), flush=True)
for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req = json.loads(line)
    if req.get("op") == "shutdown":
        break
    print(json.dumps({"id": req.get("id"), "ok": True, "detections": []}), flush=True)
'''


def test_client_roundtrip_with_fake_worker(tmp_path: Path) -> None:
    script = tmp_path / "fake_worker.py"
    script.write_text(_FAKE_WORKER, encoding="utf-8")
    client = ovd_client.OvdClient()

    async def run() -> dict[str, Any]:
        try:
            return await client.infer(
                python=sys.executable,
                script=str(script),
                model_dir=str(tmp_path),
                image_path="whatever",
                classes=["a"],
                conf=0.15,
            )
        finally:
            await client.close()

    resp = asyncio.run(run())
    assert resp["ok"] is True
    assert resp["id"] == "r1"


def test_client_fuses_after_three_start_failures(tmp_path: Path) -> None:
    client = ovd_client.OvdClient()

    async def run() -> None:
        for _ in range(ovd_client.MAX_START_FAILURES):
            with pytest.raises(ovd_client.OvdUnavailable):
                await client.infer(
                    python=str(tmp_path / "missing-python"),
                    script="x.py",
                    model_dir=str(tmp_path),
                    image_path="i",
                    classes=["a"],
                    conf=0.15,
                )
        with pytest.raises(ovd_client.OvdUnavailable, match="worker_unavailable"):
            await client.infer(
                python=str(tmp_path / "missing-python"),
                script="x.py",
                model_dir=str(tmp_path),
                image_path="i",
                classes=["a"],
                conf=0.15,
            )
        await client.close()

    asyncio.run(run())


def test_client_rejects_worker_without_handshake(tmp_path: Path) -> None:
    script = tmp_path / "silent.py"
    script.write_text("import time\ntime.sleep(0)\n", encoding="utf-8")
    client = ovd_client.OvdClient()

    async def run() -> None:
        with pytest.raises(ovd_client.OvdUnavailable):
            await client.infer(
                python=sys.executable,
                script=str(script),
                model_dir=str(tmp_path),
                image_path="i",
                classes=["a"],
                conf=0.15,
            )
        await client.close()

    asyncio.run(run())


# --- 端点 ------------------------------------------------------------------


@pytest.fixture()
def packs_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    root = tmp_path / "packs"
    root.mkdir()
    monkeypatch.setattr(config, "PACKS_ROOT", root)
    return root


@pytest.fixture()
def ovd_ready(packs_env: Path) -> Path:
    runtime = packs_env / "ovd-runtime"
    (runtime / ".venv" / "bin").mkdir(parents=True)
    (runtime / ".venv" / "bin" / "python").write_bytes(b"")
    (runtime / ".venv" / "Scripts").mkdir(parents=True)
    (runtime / ".venv" / "Scripts" / "python.exe").write_bytes(b"")
    reg.write_state("ovd-runtime", {"status": "ready"})

    model_dir = packs_env / "detect-yoloe"
    model_dir.mkdir()
    (model_dir / "yoloe-11s-seg.pt").write_bytes(b"1")
    (model_dir / "mobileclip_blt.ts").write_bytes(b"1")
    reg.write_state("detect-yoloe", {"status": "ready"})
    return model_dir


@pytest.fixture()
def client(packs_env: Path) -> TestClient:
    from app.main import app as real_app

    real_app.dependency_overrides[require_loopback] = lambda: None
    yield TestClient(real_app)
    real_app.dependency_overrides.pop(require_loopback, None)


class _FakeClient:
    def __init__(self, payload: dict[str, Any] | Exception) -> None:
        self._payload = payload
        self.calls: list[dict[str, Any]] = []

    async def infer(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        if isinstance(self._payload, Exception):
            raise self._payload
        return dict(self._payload)

    def last_stderr(self) -> str:
        return "boot log"


def _install_fake(
    monkeypatch: pytest.MonkeyPatch, payload: dict[str, Any] | Exception
) -> _FakeClient:
    fake = _FakeClient(payload)
    monkeypatch.setattr(ovd_client, "get_client", lambda: fake)
    return fake


_OK_PAYLOAD = {
    "id": "r1",
    "ok": True,
    "detections": [{"label": "car", "score": 0.62, "box": [1.0, 2.0, 3.0, 4.0]}],
    "image_size": [640, 480],
    "preview_png_base64": "UE5H",
    "ms": {"encode": 0, "set_classes": 12, "infer": 180, "post": 4},
}


def test_infer_requires_classes(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(monkeypatch, _OK_PAYLOAD)
    r = client.post("/packs/detect-yoloe/infer?classes=", content=b"x")
    assert r.status_code == 400
    assert "empty_classes" in r.json()["detail"]


def test_infer_rejects_conf_out_of_range(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(monkeypatch, _OK_PAYLOAD)
    r = client.post("/packs/detect-yoloe/infer?classes=car&conf=0.99", content=b"x")
    assert r.status_code == 400


def test_infer_truncates_class_list(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _install_fake(monkeypatch, _OK_PAYLOAD)
    names = ",".join(f"c{i}" for i in range(14))
    r = client.post(f"/packs/detect-yoloe/infer?classes={names}", content=b"x")
    assert r.status_code == 200
    body = r.json()
    assert body["truncated"] is True
    assert len(body["classes"]) == packs_mod.MAX_OVD_CLASSES
    assert len(fake.calls[0]["classes"]) == packs_mod.MAX_OVD_CLASSES


def test_infer_zero_detections_is_ok(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    payload = {k: v for k, v in _OK_PAYLOAD.items() if k != "detections"}
    payload["detections"] = []
    _install_fake(monkeypatch, payload)
    r = client.post("/packs/detect-yoloe/infer?classes=valve", content=b"x")
    assert r.status_code == 200
    assert r.json()["detections"] == []


def test_infer_passes_labels_to_worker(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = _install_fake(monkeypatch, _OK_PAYLOAD)
    r = client.post("/packs/detect-yoloe/infer?classes=car,%20person&conf=0.4", content=b"x")
    assert r.status_code == 200
    call = fake.calls[0]
    assert call["classes"] == ["car", "person"]
    assert call["conf"] == 0.4


def test_infer_worker_unavailable_maps_to_503(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(monkeypatch, ovd_client.OvdUnavailable("worker_start_timeout"))
    r = client.post("/packs/detect-yoloe/infer?classes=car", content=b"x")
    assert r.status_code == 503
    assert "开集检测不可用" in r.json()["detail"]


def test_infer_worker_decode_error_maps_to_400(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(monkeypatch, {"id": "r1", "ok": False, "error": "decode_failed"})
    r = client.post("/packs/detect-yoloe/infer?classes=car", content=b"x")
    assert r.status_code == 400
    assert "decode_failed" in r.json()["detail"]


def test_infer_saves_png_and_json(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(monkeypatch, _OK_PAYLOAD)
    saved: list[tuple[str, str, int]] = []

    def fake_save(project_id: str, name: str, data: bytes) -> str:
        saved.append((project_id, name, len(data)))
        return f"glaux-output/{name}"

    monkeypatch.setattr(packs_mod, "_save_output", fake_save)
    r = client.post(
        "/packs/detect-yoloe/infer?classes=car&project_id=prj-x&save_name=demo.png",
        content=b"x",
    )
    assert r.status_code == 200
    body = r.json()
    assert body["saved_path"] == "glaux-output/demo.png"
    assert body["saved_meta_path"] == "glaux-output/demo.json"
    assert [n for _, n, _ in saved] == ["demo.png", "demo.json"]
    # JSON 必须比 PNG 大得多（里面是框列表，不是图片），顺带证明没把两样写反
    assert saved[1][2] > saved[0][2]


def test_infer_without_project_does_not_save(
    client: TestClient, ovd_ready: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _install_fake(monkeypatch, _OK_PAYLOAD)
    called: list[str] = []
    monkeypatch.setattr(packs_mod, "_save_output", lambda *a: called.append("x") or "y")
    r = client.post("/packs/detect-yoloe/infer?classes=car", content=b"x")
    assert r.status_code == 200
    assert called == []
    assert "saved_path" not in r.json()


def test_infer_not_installed_returns_409(client: TestClient) -> None:
    r = client.post("/packs/detect-yoloe/infer?classes=car", content=b"x")
    assert r.status_code == 409
