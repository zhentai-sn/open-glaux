---
kind: living
status: implemented
---

# 26 · 开集目标检测（Open-Vocabulary Detection）

## 0. 文档状态

| 字段 | 内容 |
| --- | --- |
| 状态 | `implemented` |
| 当前阶段 | 已实现并在本机端到端跑通（Intel Core Ultra 5 225H, 14 核, CPU-only, 32GB）：热态单次 0.41–0.46 秒，模型真实调用 `detect_objects` 并落盘。业务验收待补 |
| 来源 | 2026-10-29 维护者提出：现有 RT-DETR 是闭集，希望「LLM 的输入可以直接作为检测模型的目标」，即由自然语言决定检测什么 |
| 关联主 SDD | [Glaux SDD 索引](../../README.md) · [SDD 25 可选模型组件](../25-optional-model-packs/README.md) · [SDD 15 插件契约与权限引擎](../15-agent-plugins-permissions/README.md) · [SDD 19 上下文管理](../19-context-management/README.md) · [SDD 02 智能体图像标注能力](../02-agent-image-annotation/README.md) |
| 负责人 | Glaux 项目维护者 |
| 最后更新 | 2026-10-29 |

> 状态合法值仅四个：`draft` → `ready` → `implemented` → `accepted`。

## 1. 本 SDD 负责什么

让「用户说什么，就找什么」成为可能：模型接受一组自然语言类别名，返回图像中对应目标的框。冻结六件事：

1. **模型选型**：为什么是 YOLOE-11S，以及为什么不是 Grounding DINO / OWLv2 / OmDet-Turbo。选型依据为四款候选的 CPU 实测数据，写死在 §16。
2. **常驻推理进程**：pack 推理的第二种执行形态 —— 长驻 worker，用于抵消 4–6 秒的冷启动。
3. **工具契约**：`detect_objects` 的参数、返回值、挂载条件、描述文案的分层位置。
4. **词表规则**：英文名词短语、数量上限、禁用形容词的理由与后果。
5. **产物与可视化**：检测结果 JSON 与画框图落在项目目录，可被文件栏直接打开。
6. **能力边界**：这个模型在哪类图上有效、在哪类图上无效，必须在工具描述里如实告知调用方。

## 2. 本 SDD 不负责什么

- **分割结果**：所用权重是 `-seg` 版，带一条 mask 分支（`output1`），本期不使用、不返回、不落盘。若将来要用，另立 SDD。
- **少样本微调**：不让用户标注几张图去适配自己的数据。这是另一条技术路线，与开集推理无重叠。
- **中文提示词**：不做中→英翻译层。模型侧纯英文训练，中文 token 进入文本编码器后是噪声（实测：`["汽车","人","招牌"]` 检出 0 个，`["car","person","sign"]` 检出 6 个）。翻译归调用方（LLM）完成。
- **ONNX 化**：Ultralytics 的 YOLO-World / YOLOE 导出会把词表经 `WorldDetect.fuse()` 乘进分类卷积权重（reparameterization），导出的 ONNX 只有 `images` 输入、类别数固化。开集能力在 ONNX 形态下不成立，本期不做，理由见 D-04。
- **部件级与小目标**：`wheel` / `window` / `headlight` 在一张清晰的车辆照片上全部 0 检出。本期不承诺该粒度。
- **医学影像适配**：超声、CT、WSI 上实测为 0 检出或误报（眼科 B-scan 报出 `cat` 0.52）。不做针对性处理，只在工具描述中声明不适用。
- **`detect-rtdetr` 的实现**：该条目本期从清单移除，见 D-06。

## 3. 当前阶段目标

1. `ovd-runtime` 与 `detect-yoloe` 两个 pack 可在工具界面安装、卸载，状态如实呈现。
2. 安装就绪后 `detect_objects` 工具出现在工具集，参数为 `classes: string[]`。
3. 一次调用端到端 **≤ 1.5 秒**（热态），返回框、类别、分数，并把可视化 PNG 落进项目 `glaux-output/`。
4. 未安装时该工具以 `needs_pack` 未挂载，提示可安装，行为与 `estimate_depth` 一致。

## 4. 输入来源

### 4.1 用户操作

- 在工具界面安装 / 卸载 `ovd-runtime`、`detect-yoloe`（沿用 SDD 25 §7.8）。
- 在对话中提出「帮我把图里的阀门框出来」这类请求，由模型转成 `detect_objects` 调用。

### 4.2 模型调用参数

`classes`（必填，字符串数组）、`image`（可选，缺省取当前焦点文件）、`project_id`（可选）、`conf`（可选，默认 0.15）。

### 4.3 环境变量

全部复用 SDD 25 既有变量，不新增：`GLAUX_PACKS_ROOT`、`GLAUX_PACKS_CATALOG`、`GLAUX_PACK_PROXY`、`GLAUX_PACK_MIRROR`。新增一个 `GLAUX_OVD_IDLE_SECONDS`（worker 空闲退出秒数，默认 600）。

## 5. 输出结果

### 5.1 用户可见输出

- 工具界面：两个 pack 的安装状态与体积。
- 对话：检测摘要（找到几个、每类几个、耗时）。
- 项目 `glaux-output/` 下的 `detect-<stem>-<hash>.png`（画框图）与同名 `.json`（结构化结果）。

### 5.2 系统输出

- 返回给模型的内容：摘要文本 + 画框预览图（base64 PNG），供模型判断框是否合理。
- 事件 `glaux.object_detected`（details 见 §9.4）。

## 6. 核心流程

```
用户在工具界面点安装
  → ovd-runtime 装完（torch-cpu 环境）
  → detect-yoloe 装完（权重 + 文本编码器）
  → runtime 侧 readyPacks() 感知到 ready，工具挂载

模型调用 detect_objects(classes=["valve","pipe"])
  → POST /packs/detect-yoloe/infer?classes=valve,pipe&project_id=...
  → backend 若 worker 未起：spawn ovd_worker.py（4–6 秒，仅首次）
  → 把 {image, classes, conf, out_dir} 写进 worker stdin
  → worker: 词表命中缓存则复用 txt_feats，否则 set_classes() 编一次（300–450ms）
  → worker: 推理（170–300ms），NMS，画框，写 PNG/JSON
  → worker: 回 JSON 摘要 + 预览图 base64
  → backend 原样返回给 runtime → 工具回给模型
```

## 7. 核心规则

### 7.1 模型与清单

新增两个 pack，均在 SDD 25 的机制内：

| id | type | depends_on | 内容 | 体积 |
| --- | --- | --- | --- | --- |
| `ovd-runtime` | runtime | — | torch-cpu + ultralytics + clip + timm | 约 1.2GB |
| `detect-yoloe` | model | `ovd-runtime` | YOLOE-11S-SEG + MobileCLIP-B(LT) 文本编码器 | 约 628MB |

1. `ovd-runtime` **不复用** `vision-runtime`：后者是 onnxruntime 的轻量环境（约 115MB），塞进 torch 会让只装深度估计的用户多背 1GB。两个 runtime 并存是 SDD 25 §7.1「runtime 可复用」的正常用法。
2. **`PackSpec` 新增 `extra_index_url` 字段**（可选，默认 `null`，只允许 https）。原因：torch 的 CPU 轮子发布在 `https://download.pytorch.org/whl/cpu`，pypi 上同名包是 CUDA 版（约 2.5GB）。
3. `requirements` 里 torch 版本必须带 `+cpu` 本地版本号（`torch==2.14.1+cpu`）。该版本号在 pypi 上不存在，可确保解析器只从 `extra_index_url` 取。
4. `detect-yoloe` 的两个文件：

   | name | bytes | sha256 |
   | --- | --- | --- |
   | `yoloe-11s-seg.pt` | 27803986 | `8e439445c87338b79d9ce21dec109f4621e26df67e94d26ea1a98c1e64dce3e3` |
   | `mobileclip_blt.ts` | 599764649 | `a67804d1b0f07b8b9a20c1761ec0847f34660f5fa338ec70e8f3fce68ed95e54` |

   均来自 `https://github.com/ultralytics/assets/releases/download/v8.4.0/`，与 `ultralytics==8.4.191` 配套。URL 必须钉死版本号，不使用 `latest`。
5. `license` 字段如实写 `AGPL-3.0`，界面必须显示。理由与边界见 D-07。

### 7.2 常驻 worker

1. **形态**：`ovd_worker.py`，由 backend 以 `ovd-runtime` 的 `.venv/bin/python` 启动，`stdin`/`stdout` 走 JSON Lines，一条请求一行、一条响应一行。
2. **为什么常驻**：`import torch` + 加载权重 + 加载 MobileCLIP 合计 4–6 秒。若沿用 `infer_depth.py` 的每次 spawn 模式，单次调用会从 650ms 退化到 5秒以上，等于把选 YOLOE 的理由抹掉。
3. **生命周期**：
   - 首个推理请求时惰性拉起，装不起即报错，不影响 backend 启动。
   - 空闲超过 `GLAUX_OVD_IDLE_SECONDS`（默认 600）自行退出并置 `exited`。
   - backend 退出时 `terminate()`，不等优雅关闭。
   - 进程异常退出后，下一次请求重新拉起；连续 3 次拉起失败则熔断，返回 `worker_unavailable`，直到用户手动卸载重装。
4. **主进程约束不变**：backend 与 science-core 仍不得 `import torch`。worker 是独立进程，符合既有硬不变量。
5. **词表缓存**：以 `tuple(classes)` 为键，LRU 保留最近 8 个词表的 `txt_feats`。命中时跳过文本编码，直接推理。缓存仅存活于 worker 进程内，重启即失效（不落盘：`txt_feats` 是 512 维浮点，落盘收益不抵复杂度）。
6. **单请求单响应**：worker 内串行，不并发。backend 侧用一个 `asyncio.Lock` 保证同一时刻只有一个请求在途。

### 7.3 词表规则

1. **必须英文**。中文词不报错但不产生检索意义，实测 0 检出。工具描述的措辞应引导调用方自行翻译，而不是让工具静默失败。
2. **名词短语，不加形容词**。`pickup truck` 有效；`red car` 在明显有车的图上 0 检出。颜色、材质、尺寸等修饰会稀释 CLIP 文本嵌入的匹配度。
3. **数量 1–10**。`set_classes` 开销随类数线性增长（1 类 297ms → 20 类 657ms）。超过 10 个类时工具侧截断并给出提示，不做静默扩大。
4. **同类多写法不合并**。`["car","automobile"]` 会当作两个类各自出框，由调用方负责避免。

### 7.4 挂载与工具契约

1. `detect_objects` 声明 `requires: { vision: true, pack: "detect-yoloe" }`、`projectScoped: true`。
2. **描述只放 `promptFragment`**，不得写入 `SYSTEM_PROMPT`。系统提示词只承载跨工具的行为准则；工具的存在条件、参数约束、能力边界属于工具自身，必须在未挂载时随之消失。这条是 SDD 25 实施中踩过的坑，此处作为硬约束重申。
3. `promptFragment` 必须包含四句话：什么时候用它、类别名用英文名词短语、不支持什么（部件级/医学影像/中文）、返回什么。
4. 未挂载时 `reason=needs_pack`，前端按 `needs_pack_detect-yoloe` 取文案，缺键回落通用文案。

### 7.5 产物落盘

1. 目录沿用 `OUTPUT_DIR_NAME = "glaux-output"`，与深度估计同一处。
2. 文件名为 `detect-<源文件 stem>-<8位hash>.png` / `.json`，hash 由 `(源路径, classes, conf)` 派生，保证同参数重复调用可覆盖而非堆积。
3. 路径穿越与隐藏文件名沿用既有 `_save_output` 的拒绝规则，不新写一套。
4. JSON 结构见 §9.3。PNG 是原图叠框，线宽按图像短边的 0.4% 计算，不写死像素。

### 7.6 端点

复用 SDD 25 §7.6 的 `POST /packs/{id}/infer`，只增加查询参数：

| 参数 | 必填 | 说明 |
| --- | --- | --- |
| `project_id` | 是 | 落盘目标项目 |
| `save_name` | 否 | 产物名，缺省由 backend 生成 |
| `classes` | 是 | 逗号分隔的英文类别名 |
| `conf` | 否 | 阈值，默认 0.15，范围 0.01–0.95 |

1. 请求体仍为图片字节，与深度一致，前端与 runtime 不必区分两套调用方式。
2. `INFER_SCRIPTS` 增加 `"detect-yoloe": "ovd_worker.py"`，但该脚本走常驻协议，路由层需按 pack id 分派到「一次性子进程」与「常驻 worker」两条路径。
3. 超时 30 秒（比深度的 120 秒短）：YOLOE 正常应在 1 秒内返回，30 秒未回即为异常。

### 7.7 并发与资源

1. worker 内串行；backend 侧 `asyncio.Lock` 串行；不同项目共用同一 worker。
2. 常驻内存实测 1180MB（仅模型与 torch，不含图像）。加上 backend 与前端，32GB 机器无压力；文档需注明 8GB 机器不建议安装。
3. 不设 worker 池。单 worker 已能覆盖一次一张图的交互节奏。

### 7.8 边界与降级

| 场景 | 行为 |
| --- | --- |
| 中文类别名 | 不报错，正常返回（通常 0 结果）。工具描述已前置声明，不额外弹窗 |
| 类别数为 0 | 400 `empty_classes` |
| 超过 10 个类别 | 截断到 10 并返回 `truncated: true` |
| worker 起不来 | `worker_unavailable`，提示卸载重装 |
| 图不存在 / 不可解码 | 400，复用深度估计的错误文案 |
| 一切顺利但 0 检出 | 200，`detections: []`，摘要写明「未找到与 X 匹配的目标」，不视为错误 |

## 8. 涉及对象

### 8.1 backend（新增）

- `backend/app/packs/ovd_worker.py`：常驻推理进程，JSON Lines 协议。
- `backend/app/packs/ovd_client.py`：worker 的拉起、请求排队、空闲退出、熔断。
- `backend/app/packs/visualize.py`：画框（若深度与检测共用，则从 `infer_depth.py` 抽出）。
- `backend/tests/test_ovd.py`：清单、协议、缓存、落盘、降级分支。

### 8.2 backend（改动）

- `backend/app/packs/registry.py`：`PackSpec` 加 `extra_index_url`，校验只允许 https。
- `backend/app/packs/installer.py`：把 `extra_index_url` 传给 uv。
- `backend/app/packs/catalog.json`：加两项，删 `detect-rtdetr`。
- `backend/app/routers/packs.py`：`classes`/`conf` 参数、常驻路径分派、超时。

### 8.3 agent-runtime（改动）

- `src/pi/tools/detect-objects.ts`：新工具 + `detectObjectsPrompt()`。
- `src/plugins/imaging.ts`：注册，`requires: { vision: true, pack: "detect-yoloe" }`。
- `src/packs/client.ts`：无改动（`readyPacks()` 已通用）。

### 8.4 前端（改动）

- `src/components/context/ToolsSection.tsx`：无需新增逻辑（`PackControl` 已按 pack 渲染），只需确认两个新 pack 的文案键存在。
- `src/i18n/*`：`needs_pack_detect-yoloe` 文案。

## 9. 数据或字段要求

### 9.1 catalog 条目

```json
{
  "id": "ovd-runtime",
  "type": "runtime",
  "depends_on": null,
  "display_name": "开集检测运行时",
  "description": "torch-cpu + ultralytics + MobileCLIP 的独立环境；仅开集检测组件使用",
  "license": "AGPL-3.0",
  "bytes": 1200000000,
  "requirements": [
    "torch==2.14.1+cpu",
    "torchvision==0.29.1+cpu",
    "ultralytics==8.4.191",
    "clip-anytorch==2.6.0",
    "timm==1.0.30",
    "ftfy",
    "regex"
  ],
  "index_url": "https://mirrors.tuna.tsinghua.edu.cn/pypi/web/simple",
  "extra_index_url": "https://download.pytorch.org/whl/cpu"
}
```

### 9.2 worker 协议

请求（一行 JSON）：

```json
{"id": "req-1", "image": "/abs/path.png", "classes": ["valve", "pipe"],
 "conf": 0.15, "out_png": "/abs/detect-x.png", "out_json": "/abs/detect-x.json"}
```

响应（一行 JSON）：

```json
{"id": "req-1", "ok": true, "ms": {"encode": 0, "infer": 214, "post": 9},
 "detections": [{"label": "valve", "score": 0.62, "box": [12.0, 40.5, 88.3, 120.1]}],
 "preview_png_base64": "iVBORw0..."}
```

失败：`{"id": "req-1", "ok": false, "error": "decode_failed"}`。

### 9.3 落盘 JSON

```json
{
  "kind": "open-vocabulary-detection",
  "source": "tech_401.tiff",
  "image_size": [636, 398],
  "classes": ["valve", "pipe"],
  "conf": 0.15,
  "model": "yoloe-11s-seg",
  "detections": [{"label": "valve", "score": 0.62, "box": [12.0, 40.5, 88.3, 120.1]}],
  "counts_by_label": {"valve": 1},
  "elapsed_ms": 231
}
```

### 9.4 事件 payload

`glaux.object_detected`：`{source, n_total, counts_by_label, png_path, elapsed_ms}`。

## 10. 幂等规则

1. 同一 `(源路径, classes, conf)` 重复调用，产物路径相同，覆盖写入。
2. `classes` 顺序不同视为不同词表（影响 `txt_feats` 排布），不合并缓存。
3. 重复安装同一 pack 幂等返回当前任务（SDD 25 §7.4 既有行为）。

## 11. 状态或生命周期规则

| 对象 | 状态 | 迁移 |
| --- | --- | --- |
| worker | `absent` → `starting` → `ready` → `idle` → `exited` | 首个请求拉起；空闲超时进 `idle` 再退出；异常退出回 `absent` |
| worker | `absent` → `broken` | 连续 3 次拉起失败，需手动卸载重装 |
| 工具挂载 | `unmounted(needs_pack)` ↔ `mounted` | 完全由 pack 状态驱动 |

worker 状态仅在内存，不落盘（进程死即失效，与 pack 状态的文件系统真值原则不同，这里没有需要跨重启保留的东西）。

## 12. 审计或事件规则

1. 每次推理记一行日志：`pack=detect-yoloe classes=... n=... encode_ms=... infer_ms=...`。
2. worker 拉起、异常退出、熔断各记一行 warn。
3. 不记录图像内容，不记录 base64。

## 13. 异常和人工处理

| 异常 | 处理 |
| --- | --- |
| torch 安装失败（网络） | 沿用 SDD 25 的 `failed` + 阶段信息，用户重试 |
| 权重 sha256 不匹配 | 同上，`checksum_mismatch` |
| worker 拉起超时（>20s） | 杀掉并记为一次失败，计入熔断计数 |
| 推理时 OOM | worker 退出，backend 返回 `worker_unavailable`，下次重拉 |
| 用户卸载 runtime 但留着 model | backend 拒绝（`pack_in_use`，SDD 25 既有规则） |

## 14. 与其他 SDD 的调用关系

| SDD | 关系 |
| --- | --- |
| 25 可选模型组件 | 本 SDD 是它的第二个消费方：新增一个 runtime 类型的 pack 与一个 model pack，并扩展 `extra_index_url`。挂载判定、安装流程、端点契约全部复用 |
| 15 插件契约与权限引擎 | `requires.pack` 与 `UnmountedReason="needs_pack"` 在 25 中引入，本 SDD 沿用 |
| 19 上下文管理 | 工具分区对 `needs_pack` 工具显示安装入口（D-12） |
| 02 智能体图像标注能力 | 检测结果可作为标注建议的来源，但本 SDD 不写入标注，只落盘 |

## 15. 验收标准

### 15.1 清单与安装

1. `catalog.json` 含 `ovd-runtime` 与 `detect-yoloe`，`detect-rtdetr` 已移除；`load_catalog()` 通过严格校验。
2. `ovd-runtime` 的 `extra_index_url` 只在 https 时被接受，缺失时仍按原逻辑工作。
3. 在本机执行安装，`ovd-runtime` 装出可用 `.venv`，`import torch` 成功且 `torch.__version__` 含 `+cpu`。
4. `detect-yoloe` 下载两个文件，sha256 与清单一致。
5. 卸载 `detect-yoloe` 后 `ovd-runtime` 可单独卸载；反过来被拒绝并返回 409。

### 15.2 推理

6. 热态单次调用（含落盘）≤ 1.5 秒。
7. 同一词表第二次调用跳过文本编码（`encode` 阶段为 0ms）。
8. 在 `car.jpg` 上 `classes=["car"]` 检出至少 1 个框，与人工判断一致。
9. `detect_objects` 的返回里包含预览图，模型能据此判断框是否合理。

### 15.3 边界

10. 中文类别名返回 200 且不崩溃。
11. 类别数 > 10 时截断并标记 `truncated: true`。
12. 不存在的图片返回 400，文案与深度估计一致。
13. 0 检出返回 200，摘要写明未匹配。

### 15.4 挂载与文案

14. 未安装时 `detect_objects` 不出现在工具集，`promptFragment` 不进入上下文。
15. 安装后即出现，无需重启 runtime（TTL 内生效）。
16. 系统提示词中不含 `detect_objects` 字样（快照测试锁定）。

### 15.5 安全与许可

17. 权重 URL 均为 https，`sha256` 必填校验生效。
18. 工具界面显示 `AGPL-3.0` 标记。
19. 产物路径拒绝穿越与隐藏名。
20. backend 进程内 `import torch` 会失败（用测试断言 sys.modules）。

### 15.6 端到端

21. 在真实会话里，用户说「把图里的车框出来」，模型调用 `detect_objects` 并在 `glaux-output/` 生成可打开的 PNG。
22. 卸载 pack 后同一句话不再触发该工具，模型如实说明能力缺失。

## 16. 决策记录

### D-01 选 YOLOE-11S，四款候选实测对比

2026-10-29 实测，同机同环境（CPU-only），均为预热后中位数：

| 模型 | 许可 | 换词表 | 检测 | 单次总耗时 | 依赖 |
| --- | --- | --- | --- | --- | --- |
| Grounding DINO tiny (int8 ONNX) | Apache-2.0 | 0 | 5.4s | 5.4s | 复用，0 新增 |
| Grounding DINO tiny (fp32 ONNX) | Apache-2.0 | 0 | 7.8–10.5s | 7.8s+ | 同上 |
| OmDet-Turbo-S (PyTorch) | Apache-2.0 | — | 10.5–14.3s | 10.5s | torch |
| YOLO-World v2-S (PyTorch) | GPL-3.0 | ~1.3s | 198ms | 1.5s | torch |
| **YOLOE-11S (PyTorch)** | AGPL-3.0 | 368–447ms | 173–296ms | **~650ms** | torch |

Grounding DINO 虽然许可与项目一致且 ONNX 现成，但 5.4 秒被维护者明确否决（「太慢了」）。OmDet-Turbo 的 10.5 秒不是模型本身的问题，是 transformers 实现的 Python 开销，但现状就是不可用。YOLOE 的 650ms 与既有 `estimate_depth`（0.5–0.8s）同量级，交互节奏一致。

### D-02 接受 AGPL-3.0

Ultralytics 的代码与模型权重同为 AGPL-3.0。处理方式：不 import、不分发其代码，只在清单里声明包名，由用户主动安装到独立 venv，运行时以子进程（非链接）调用。Glaux 本体仍为 Apache-2.0。

风险如实记录：严格的解释可能认为「运行时调用」构成组合工作。本项目为个人自用工具，接受该风险；若将来对外分发，须重新评估，可能的替代是改走 D-01 表中 Apache 许可但更慢的路线。

### D-03 常驻 worker 而非每次子进程

冷启动 4–6 秒（`import torch` + 权重 + MobileCLIP）。沿用 `infer_depth.py` 的一次性 spawn 会让 650ms 变成 5 秒以上，选 YOLOE 的前提消失。代价是 worker 常驻 1180MB 内存与一套进程管理代码，接受。

### D-04 不做 ONNX

YOLO-World 与 YOLOE 导出后均为：

```
IN : [('images', [1, 3, 640, 640])]
OUT: [('output0', [1, 8, 8400])]      # 8 = 4 框 + 4 类，词表已固化
```

根因是 `WorldDetect.fuse()` 把文本嵌入乘进了分类卷积权重（reparameterization）。要保留动态词表须自写 forward 包装并另导 MobileCLIP 文本编码器 ONNX，估计 1–2 天，且 AGPL 问题不因此消失。本期不做，若将来延迟成为瓶颈再评估。

### D-05 词表强制英文、禁止形容词

实测中文 0 检出（`["汽车","人","招牌"]`），英文 6 检出（`["car","person","sign"]`）；`["pickup truck"]` 有效，`["red car"]` 在有车的图上 0 检出。模型侧为纯英文训练 + CLIP 的修饰词稀释效应，属模型固有行为，不可通过参数调整规避，只能在使用侧约束。

### D-06 从清单移除 detect-rtdetr

该条目自 SDD 25 起只在清单中、无推理脚本、未安装验证，属半成品。YOLOE 开集且更快（650ms vs 313ms 但能力更宽），保留闭集条目的收益不足以抵消「一个列得出来但跑不起来的组件」带来的困惑。若将来需要闭集的高精度与低延迟，重新立条目并同时交付推理脚本。

### D-07 模型用 `-seg` 版

Ultralytics 未发布 `yoloe-11s.pt`（纯检测版），只有 `-seg`。多出的一条 mask 分支（`output1: [1,32,160,160]`）在推理时不使用，不影响检测输出，也不额外落盘。

### D-08 描述放 promptFragment，不进系统提示词

SDD 25 实施时曾把工具描述写进 `SYSTEM_PROMPT`，被维护者指出层级错误：系统提示词承载跨工具的行为准则，工具的存在条件与能力边界必须在工具未挂载时一同消失。本 SDD 以快照测试锁定该约束。

## 17. 待确认问题

1. ~~**是否需要闭集退路**~~（实现期已结）：`detect-rtdetr` 移除后若 `ovd-runtime` 装不上，就没有更轻的检测能力。但实测 `ovd-runtime` 装完 1.3GB、`detect-yoloe` 70 秒下完，失败风险主要在 572MB 的文本编码器；与其养一个半成品闭集条目，不如把权重下载的超时与重试做扎实（已在 T6 修）。结论：不需要。
2. **是否要按项目缓存已用词表**：目前缓存只在 worker 内存。若某个项目反复用同一组词，落盘 `txt_feats` 能省 300–450ms，但会引入缓存失效与版本迁移问题。暂不做。
3. **`estimate_depth` 与 `detect_objects` 是否应合并为一次「图像理解」调用**：两者都返回图像级产物且都可慢，合并能省一次图传与一次交互。但合并后任一模块未安装就无法调用，耦合度上升。暂不做。
