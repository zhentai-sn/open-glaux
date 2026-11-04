---
kind: record
status: done
title: "实施计划：开集目标检测（Open-Vocabulary Detection）"
date: 2026-10-29
---

# 实施计划：开集目标检测（Open-Vocabulary Detection）

- 规范依据：[SDD 26 · 开集目标检测](../sdd/feats/26-open-vocabulary-detection/README.md)
- 上位约束：[SDD 25 · 可选模型组件](../sdd/feats/25-optional-model-packs/README.md)（pack 机制、挂载判定、端点契约全部复用）
- 调研依据：本机四款开集检测候选的 CPU 实测（Grounding DINO tiny 5.4s / OmDet-Turbo 10.5s / YOLO-World 1.5s / YOLOE 650ms）、中文 prompt 失效、形容词稀释、ONNX 导出固化词表（会话内 2026-10-29 基线，已写入 SDD 26 §16）

## 0 目标与边界

达成：用户在工具界面装好两个 pack 后，模型可以调用 `detect_objects(classes=["valve","pipe"])`，在 1.5 秒内拿回框与画框预览图，产物落在项目 `glaux-output/`。

不做：分割 mask、少样本微调、中文提示词、ONNX 化、部件级精度、医学影像适配、`detect-rtdetr` 实现（SDD 26 §2）。

## 1 任务分解

### T1 · 清单与 schema 扩展（根任务）

- 写域：`backend/app/packs/catalog.json`、`backend/app/packs/registry.py`、`backend/app/packs/installer.py`、`backend/tests/test_packs.py`
- 内容
  1. `catalog.json` 新增 `ovd-runtime`(runtime, AGPL-3.0, ~1.2GB, `extra_index_url` 指 pytorch cpu) 与 `detect-yoloe`(model, depends `ovd-runtime`, 两个文件含真实 sha256/bytes)；**删除 `detect-rtdetr`**
  2. `registry.PackSpec` 新增 `extra_index_url: str | None`，校验只允许 https，缺省 `None`
  3. `installer` 把 `extra_index_url` 传给 `uv pip install --extra-index-url`
- 验收：清单含四项（`vision-runtime`、`depth-dav2s`、`ovd-runtime`、`detect-yoloe`）；`extra_index_url` 为 http 时抛错；`detect-rtdetr` 已不在清单；既有 27 个 pack 测试全绿
- 依赖：无

### T2 · 常驻 worker 与客户端

- 写域：`backend/app/packs/ovd_worker.py`、`backend/app/packs/ovd_client.py`、`backend/tests/test_ovd.py`
- 内容
  1. `ovd_worker.py`：stdin/stdout JSON Lines；加载 `YOLOE` + MobileCLIP；`tuple(classes)` → `txt_feats` 的 LRU(8) 缓存；推理 → NMS(0.5) → 按图像短边 0.4% 计算线宽用 PIL 画框 → 写 PNG/JSON → 回 {detections, ms, preview_png_base64}
  2. `ovd_client.py`：惰性拉起（首次请求）、`asyncio.Lock` 串行、空闲 `GLAUX_OVD_IDLE_SECONDS` 退出、异常重启、连续 3 次拉起失败熔断为 `worker_unavailable`、backend 退出时 terminate
  3. 单测：协议编解码、缓存命中判定、熔断计数、超时；用假 worker 脚本（echo 协议）避免安装真实依赖
- 验收：同一词表第二次请求不再编码；worker 崩溃后下一次请求能重拉；假 worker 下协议往返正确
- 依赖：T1（catalog 决定 python 路径，但单测可用 mock）

### T3 · 路由接线

- 写域：`backend/app/routers/packs.py`、`backend/tests/test_ovd.py`
- 内容：`POST /packs/detect-yoloe/infer` 增加 `classes`（逗号分隔，必填）、`conf`（默认 0.15，范围 0.01–0.95）、`save_name`；按 pack id 分派「一次性子进程」与「常驻 worker」两条路径；超时 30 秒；`INFER_SCRIPTS` 登记
- 验收：`classes` 缺失 400 `empty_classes`；>10 类截断并标 `truncated`；图不存在 400 且文案与深度一致；0 检出返回 200
- 依赖：T2

### T4 · 工具注册与 promptFragment

- 写域：`agent-runtime/src/pi/tools/detect-objects.ts`、`agent-runtime/src/plugins/imaging.ts`、`agent-runtime/src/pi/tools/__tests__/`
- 内容
  1. 新工具 `detect_objects(classes: string[], image?, project_id?, conf?)`；`requires: { vision: true, pack: "detect-yoloe" }`、`projectScoped: true`
  2. `detectObjectsPrompt()` 中英双份，必须包含四句：什么时候用、英文名词短语且不加形容词、不支持什么（部件级/医学影像/中文）、返回什么
  3. `imaging.ts` 注册，`promptFragment` 只在已挂载时拼接
- 验收：未挂载时 `promptFragment` 不进入上下文；系统提示词快照里 `detect_objects` 出现 0 次；工具描述随界面语言切换
- 依赖：T3（契约），可与 T3 并行开发

### T5 · 前端文案与许可标记

- 写域：`frontend/src/i18n/{zh,en}.ts`、`frontend/src/components/context/ToolsSection.tsx`（若需显示许可）
- 内容：`needs_pack_detect-yoloe` 文案；两个新 pack 的显示名与说明；`PackControl` 显示 `AGPL-3.0` 标记（SDD 26 §15.5 第 18 条）
- 验收：未装时显示「需安装开集检测组件」，装完即变为已挂载；许可标记可见
- 依赖：T1（清单内容）、T3（端点）

### T6 · 真机端到端

- 写域：无（验证）
- 内容：本机装 `ovd-runtime`（约 1.2GB）+ `detect-yoloe`（约 628MB）；在 `car.jpg` 上跑 `classes=["car"]`；真实会话里说「把图里的车框出来」，确认模型调用工具并落盘
- 验收：SDD 26 §15.6 通过；热态单次 ≤1.5 秒；产物可在文件栏打开
- 依赖：T3、T4、T5

### T7 · 文档同步

- 写域：`docs/architecture.zh-CN.md`、`docs/sdd/feats/26-open-vocabulary-detection/README.md`（状态）、本文件（§4 执行结果）
- 内容：路由表补 `classes`/`conf` 参数；架构总览补 `ovd_worker.py`；SDD 26 状态 `ready → implemented`
- 验收：活文档与代码一致
- 依赖：T6

## 2 执行顺序

```mermaid
flowchart LR
    T1 --> T2 --> T3
    T3 --> T4
    T3 --> T5
    T4 --> T6
    T5 --> T6
    T6 --> T7
```

T4 与 T5 可并行；T2 与 T1 强依赖（catalog 决定 runner 路径）。

## 3 风险与回滚

| 风险 | 处置 |
| --- | --- |
| torch CPU 轮子从 pytorch index 取不到（国内网络） | `extra_index_url` 失败时安装置 `failed` 并保留阶段信息；可改用 `GLAUX_PACK_MIRROR` 指向内网镜像 |
| 1.2GB 依赖安装耗时超出用户耐心 | 进度按阶段写 `.progress.json`，前端 500ms 轮询；文档写明预计 4–6 分钟 |
| 常驻 worker 泄漏（重启后残留进程） | `.state.json` 不记录 worker pid（worker 与 pack 状态无关）；backend 启动时不扫描残留，靠 OS 回收 + 空闲超时自退 |
| worker 内存 1.2GB 挤占 | 空闲超时退出；文档注明 8GB 机器不建议安装 |
| 词表为中文时静默返回 0 | 工具描述前置声明；不额外弹窗（返回 200 + 空结果） |
| AGPL 合规争议 | 进程隔离 + 用户主动安装 + 界面标注许可；风险记录在 SDD 26 D-02 |

回滚：新增文件为 `ovd_worker.py`/`ovd_client.py`/`detect-objects.ts`，删除即可；`catalog.json` 回退到四项变三项；无数据库与配置迁移。

## 4 执行结果（2026-10-29）

| 任务 | 状态 | 证据 |
| --- | --- | --- |
| T1 清单与 schema | 完成 | `catalog.json` 四项（移除 `detect-rtdetr`）；`PackSpec.extra_index_url` + https 校验；`installer` 传 `--extra-index-url`；`test_packs.py` 30 项 |
| T2 常驻 worker | 完成 | `ovd_worker.py`（JSON Lines、`txt_feats` LRU(8)、写 PNG 文件）+ `ovd_client.py`（惰性拉起、串行、空闲自退、熔断）；`test_ovd.py` 16 项 |
| T3 路由接线 | 完成 | `/packs/detect-yoloe/infer` 支持 `classes`/`conf`；常驻分派；`empty_classes` 400、超类截断、0 检出 200 |
| T4 工具与提示词 | 完成 | `detect-objects.ts` + `imaging.ts` 注册；`packs-mount.test.ts` 锁定「片段只在挂载时下发、系统提示词不含工具名」；`detect-objects.test.ts` 5 项 |
| T5 前端文案 | 完成 | `PackControl` 显示 `AGPL-3.0` 徽标（非 Apache 用 `--crit` 高亮）；`pack_license_hint` 中英文案 |
| T6 真机端到端 | 完成 | `ovd-runtime` 17.8s（uv 缓存）、`detect-yoloe` 70s（628MB）；热态 0.41–0.46s；模型真实调用 `detect_objects(classes=car,truck,person)` 并落盘 `detect-nat-10237844-…png/.json` |
| T7 文档同步 | 完成 | 架构总览补 `/packs` 参数与两个 runtime 的区分；SDD 26 → `implemented`；索引同步 |

### 实现期偏差

| 偏差 | 原因 | 处置 |
| --- | --- | --- |
| `ovd_client` 的流上限设为 64MB | worker 原计划把画框图以 base64 放协议行，实测触发 `Separator is not found, and chunk exceed the limit`（默认行上限 64KB） | 改为 worker 将 PNG 写入请求指定的临时文件，backend 读回再 base64；协议行回到 KB 级。流上限放宽仅作防御 |
| installer 的 httpx `read` 超时 60s → 300s | GitHub Release 的 CDN 在 572MB 的 `mobileclip_blt.ts` 下载中途把速率压到接近 0，60s 单次读超时必现（首次安装连报两次 `network_error: timed out`） | 只放宽 read，`connect` 保持 20s；`test_packs.py` 全绿 |
| `_Reporter.state()` 成功时清理 `detail` | 失败安装留下的 `detail` 在成功后仍残留在 `.state.json` 里，与 `error: null` 自相矛盾 | 在 `state()` 内按 `error is None` 清理，并把本次安装的残留手工清掉 |

### 实测数据（同机，CPU-only）

| 场景 | 耗时 |
| --- | --- |
| 首次调用（含 worker 冷启动 + 预热） | 8.3 s |
| 新词表（需跑 MobileCLIP 文本编码） | 1.28 s |
| 同词表第二次起（热态） | **0.41–0.46 s**（encode 0ms、infer 198–239ms、画框+PNG 199–217ms） |
| 中文类别名 | 200 + 0 检出（符合 SDD 26 D-05） |
| 空类别名 | 400 `empty_classes` |
| 医学影像（`001_HC.png`） | 200 + 1 个误报（`cat` 0.52），符合 SDD 26 §2 声明的边界 |
