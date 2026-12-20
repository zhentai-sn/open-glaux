"""开集检测常驻 worker 的客户端（SDD 26 §7.2）。

职责：惰性拉起、请求串行、空闲退出、异常重启、连续失败熔断。worker 本身无状态，
所有路径与落盘都由 backend 决定，这里只负责进程与协议。
"""

from __future__ import annotations

import asyncio
import json
import time
from collections import deque
from typing import Any

from .. import config

START_TIMEOUT = 20.0
INFER_TIMEOUT = 30.0
MAX_START_FAILURES = 3
REAP_INTERVAL = 30.0
STDERR_KEEP = 40
STREAM_LIMIT = 64 * 1024 * 1024


class OvdUnavailable(RuntimeError):
    """worker 起不来或已熔断 —— 调用方应提示卸载重装，而不是重试。"""


class OvdClient:
    def __init__(self) -> None:
        self._proc: asyncio.subprocess.Process | None = None
        self._lock: asyncio.Lock | None = None
        self._stderr: deque[str] = deque(maxlen=STDERR_KEEP)
        self._stderr_task: asyncio.Task[None] | None = None
        self._reaper: asyncio.Task[None] | None = None
        self._failures = 0
        self._last_used = 0.0
        self._seq = 0

    @property
    def running(self) -> bool:
        return self._proc is not None and self._proc.returncode is None

    def _mutex(self) -> asyncio.Lock:
        # 事件循环可能晚于对象创建，锁必须惰性建
        if self._lock is None:
            self._lock = asyncio.Lock()
        return self._lock

    def last_stderr(self) -> str:
        return "\n".join(self._stderr)

    async def infer(
        self,
        *,
        python: str,
        script: str,
        model_dir: str,
        image_path: str,
        classes: list[str],
        conf: float,
        out_png: str | None = None,
    ) -> dict[str, Any]:
        if self._failures >= MAX_START_FAILURES:
            raise OvdUnavailable("worker_unavailable")
        async with self._mutex():
            await self._ensure(python, script, model_dir)
            assert self._proc is not None and self._proc.stdin is not None
            assert self._proc.stdout is not None
            self._seq += 1
            req = {"id": f"r{self._seq}", "image": image_path, "classes": classes, "conf": conf}
            if out_png:
                req["out_png"] = out_png
            try:
                self._proc.stdin.write((json.dumps(req, ensure_ascii=False) + "\n").encode())
                await self._proc.stdin.drain()
                line = await asyncio.wait_for(self._proc.stdout.readline(), INFER_TIMEOUT)
            except (TimeoutError, BrokenPipeError, ConnectionResetError) as exc:
                await self._discard()
                raise OvdUnavailable(f"worker_io: {exc}") from exc
            if not line:
                await self._discard()
                raise OvdUnavailable("worker_exited")
            self._last_used = time.monotonic()
            try:
                return json.loads(line)
            except json.JSONDecodeError as exc:
                raise OvdUnavailable("worker_protocol") from exc

    async def _ensure(self, python: str, script: str, model_dir: str) -> None:
        if self.running:
            return
        await self._discard()
        try:
            proc = await asyncio.create_subprocess_exec(
                python,
                script,
                model_dir,
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                cwd=model_dir,
                # 协议行可能很长（base64 预览图），默认 64KB 行上限会直接报错
                limit=STREAM_LIMIT,
            )
        except OSError as exc:
            self._failures += 1
            raise OvdUnavailable(f"worker_spawn: {exc}") from exc
        self._proc = proc
        self._stderr_task = asyncio.create_task(self._drain(proc))
        assert proc.stdout is not None
        try:
            line = await asyncio.wait_for(proc.stdout.readline(), START_TIMEOUT)
        except TimeoutError as exc:
            await self._discard()
            self._failures += 1
            raise OvdUnavailable("worker_start_timeout") from exc
        hello: dict[str, Any] = {}
        if line:
            try:
                hello = json.loads(line)
            except json.JSONDecodeError:
                hello = {}
        if not hello.get("hello"):
            await self._discard()
            self._failures += 1
            raise OvdUnavailable("worker_handshake_failed")
        self._failures = 0
        self._last_used = time.monotonic()
        self._start_reaper()

    async def _drain(self, proc: asyncio.subprocess.Process) -> None:
        if proc.stderr is None:
            return
        while True:
            line = await proc.stderr.readline()
            if not line:
                return
            self._stderr.append(line.decode("utf-8", "replace").rstrip())

    async def _discard(self) -> None:
        proc, self._proc = self._proc, None
        task, self._stderr_task = self._stderr_task, None
        if task is not None and not task.done():
            task.cancel()
        if proc is not None and proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                pass
            try:
                await proc.wait()
            except ProcessLookupError:
                pass

    def _start_reaper(self) -> None:
        if self._reaper is None or self._reaper.done():
            self._reaper = asyncio.create_task(self._reap_loop())

    async def _reap_loop(self) -> None:
        idle = config.OVD_IDLE_SECONDS
        while True:
            await asyncio.sleep(REAP_INTERVAL)
            if self._proc is None:
                return
            lock = self._mutex()
            if lock.locked():
                continue
            if time.monotonic() - self._last_used < idle:
                continue
            async with lock:
                await self._discard()
            return

    async def close(self) -> None:
        for task in (self._reaper, self._stderr_task):
            if task is not None and not task.done():
                task.cancel()
        self._reaper = None
        self._stderr_task = None
        async with self._mutex():
            await self._discard()
        self._failures = 0


_client = OvdClient()


def get_client() -> OvdClient:
    return _client
