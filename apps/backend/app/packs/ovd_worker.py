"""开集检测常驻推理进程（SDD 26 §7.2）。

由 backend 以 ``ovd-runtime`` 的解释器拉起，``stdin``/``stdout`` 走 JSON Lines：
一条请求一行、一条响应一行。进程常驻的理由是冷启动要 4–6 秒（import torch + 权重 +
MobileCLIP），每次重建会把 650ms 退化成 5 秒以上。

    <runtime>/.venv/bin/python ovd_worker.py <model_dir>

``model_dir`` 内需同时有 ``yoloe-11s-seg.pt`` 与 ``mobileclip_blt.ts``；进程会 chdir 到该
目录，让 ultralytics 就地找到文本编码器而不是去下载。

主进程仍不得 import torch —— 这里的一切都在子进程内（SDD 26 §7.2 第 4 条）。
"""

from __future__ import annotations

import base64
import io
import json
import os
import sys
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any

CACHE_SIZE = 8
DEFAULT_CONF = 0.15


class _LruCache:
    """按词表缓存 ``txt_feats``，命中即跳过 MobileCLIP 文本编码（300–450ms）。"""

    def __init__(self, size: int = CACHE_SIZE) -> None:
        self._size = size
        self._data: OrderedDict[tuple[str, ...], Any] = OrderedDict()

    def get(self, key: tuple[str, ...]) -> Any | None:
        if key not in self._data:
            return None
        self._data.move_to_end(key)
        return self._data[key]

    def put(self, key: tuple[str, ...], value: Any) -> None:
        self._data[key] = value
        self._data.move_to_end(key)
        while len(self._data) > self._size:
            self._data.popitem(last=False)


def _line_width(size: tuple[int, int]) -> int:
    return max(2, round(min(size) * 0.004))


def _draw(image: Any, detections: list[dict[str, Any]]) -> Any:
    from PIL import ImageDraw

    out = image.copy()
    draw = ImageDraw.Draw(out)
    width = _line_width(image.size)
    for d in detections:
        box = d["box"]
        draw.rectangle(box, outline=(255, 60, 60), width=width)
        draw.text((box[0] + 3, box[1] + 3), f"{d['label']} {d['score']:.2f}", fill=(255, 60, 60))
    return out


def _png_base64(image: Any) -> str:
    buf = io.BytesIO()
    image.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _handle(model: Any, cache: _LruCache, req: dict[str, Any]) -> dict[str, Any]:
    from PIL import Image

    rid = req.get("id")
    image_path = req.get("image")
    classes = [str(c).strip() for c in (req.get("classes") or []) if str(c).strip()]
    conf = float(req.get("conf") or DEFAULT_CONF)
    if not image_path or not Path(image_path).is_file():
        return {"id": rid, "ok": False, "error": "image_not_found"}
    if not classes:
        return {"id": rid, "ok": False, "error": "empty_classes"}

    Image.MAX_IMAGE_PIXELS = None
    try:
        image = Image.open(image_path).convert("RGB")
    except Exception:  # noqa: BLE001 - 任何解码失败都归为一类
        return {"id": rid, "ok": False, "error": "decode_failed"}

    key = tuple(classes)
    encode_ms = 0.0
    tpe = cache.get(key)
    if tpe is None:
        t0 = time.perf_counter()
        tpe = model.get_text_pe(list(classes))
        encode_ms = (time.perf_counter() - t0) * 1000
        cache.put(key, tpe)

    t0 = time.perf_counter()
    model.set_classes(list(classes), tpe)
    set_ms = (time.perf_counter() - t0) * 1000

    t0 = time.perf_counter()
    result = model.predict(image, conf=conf, iou=0.5, device="cpu", verbose=False)[0]
    infer_ms = (time.perf_counter() - t0) * 1000

    t0 = time.perf_counter()
    detections = [
        {
            "label": classes[int(b.cls)],
            "score": round(float(b.conf), 4),
            "box": [round(float(v), 1) for v in b.xyxy[0]],
        }
        for b in result.boxes
    ]
    detections.sort(key=lambda d: -d["score"])
    annotated = _draw(image, detections)
    # 大图的 base64 会撑爆单行协议（默认行上限 64KB），优先落文件由 backend 读回
    out_png = req.get("out_png")
    if out_png:
        annotated.save(out_png, format="PNG")
        preview: dict[str, Any] = {"png_path": out_png}
    else:
        preview = {"preview_png_base64": _png_base64(annotated)}
    post_ms = (time.perf_counter() - t0) * 1000

    return {
        "id": rid,
        "ok": True,
        "detections": detections,
        "image_size": list(image.size),
        **preview,
        "ms": {
            "encode": round(encode_ms),
            "set_classes": round(set_ms),
            "infer": round(infer_ms),
            "post": round(post_ms),
        },
    }


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print("usage: ovd_worker.py <model_dir>", file=sys.stderr)
        return 2
    model_dir = Path(argv[1])
    if not (model_dir / "yoloe-11s-seg.pt").is_file():
        print(f"权重缺失：{model_dir / 'yoloe-11s-seg.pt'}", file=sys.stderr)
        return 3
    # chdir 让 ultralytics 就地找到 mobileclip_blt.ts；请求里的路径都是绝对路径，不受影响
    os.chdir(model_dir)

    proto = sys.stdout
    sys.stdout = sys.stderr  # ultralytics 的 print 不得污染协议通道

    import torch

    threads = min(16, os.cpu_count() or 4)
    torch.set_num_threads(threads)
    from ultralytics import YOLOE

    t0 = time.perf_counter()
    model = YOLOE(str(model_dir / "yoloe-11s-seg.pt"))
    # 预热一次：让 MobileCLIP 与检测头完成首次构建，把开销压在启动而不是第一单
    try:
        import numpy as np

        model.set_classes(["warmup"], model.get_text_pe(["warmup"]))
        model.predict(np.zeros((64, 64, 3), dtype=np.uint8), device="cpu", verbose=False)
    except Exception:  # noqa: BLE001 - 预热失败不影响主流程
        pass
    load_s = time.perf_counter() - t0

    proto.write(json.dumps({"hello": True, "load_s": round(load_s, 2)}) + "\n")
    proto.flush()

    cache = _LruCache()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        if req.get("op") == "ping":
            resp: dict[str, Any] = {"id": req.get("id"), "ok": True, "pong": True}
        elif req.get("op") == "shutdown":
            break
        else:
            try:
                resp = _handle(model, cache, req)
            except Exception as exc:  # noqa: BLE001 - 单请求异常不应打死常驻进程
                resp = {"id": req.get("id"), "ok": False, "error": f"internal: {exc}"[:400]}
        proto.write(json.dumps(resp, ensure_ascii=False) + "\n")
        proto.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
