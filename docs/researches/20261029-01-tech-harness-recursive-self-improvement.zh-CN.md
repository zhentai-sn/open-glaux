---
kind: record
status: draft
---

# 递归自我改进的 Agent Harness：2026 年学界进展与对 Glaux 的映射

> **用途**：梳理 2026 年「agent harness 可被自动改进、乃至递归自我改进」这条研究线的方法、评估方式与已暴露的问题，为 Glaux 是否、以及如何建设 harness 级可插拔与评估能力提供依据。
> **日期**：2026-10-29 · **类别**：tech（技术）
> **依据**：[纲领](../roadmaps/charter.zh-CN.md) 第五节「Glaux 是 harness」、第六节「环境的四个要素」· [SDD 15 智能体插件契约与权限引擎](../sdd/feats/15-agent-plugins-permissions/README.md) · [SDD 21 运行轨迹](../sdd/feats/21-run-trajectory/README.md) · [SDD 26 开集目标检测](../sdd/feats/26-open-vocabulary-detection/README.md)
> **半衰期提醒**：本文覆盖的论文集中在 2026-02 至 2026-10，该方向迭代周期约 2–3 个月。数字均来自论文摘要或二手报道，未经复现；第 7 节列出全部待复核条目。

---

## 0. 结论

- **这个方向已经成型，不再是个别工作的偶然命名。** 2026 年 2 月到 10 月形成了「把 harness 当优化对象 → agent 自己诊断并改 harness → 加正则约束 → 面向开放世界与工程框架」的完整演进，且已有三份综述、至少四个评估基准、一个 Apache-2.0 开源框架。
- **2026 下半年的重心已从「能不能改进」转向「怎么证明改进是真的」。** 出现了明确的反方证据：harness 搜索与最终评估共用同一 benchmark 造成过拟合；增益的一部分可被 test-time scaling 和重复采样解释；有工作指出自动进化可能比不过简单的 test-time scaling 基线（第 4 节）。
- **对 Glaux 的判断一：不该做第 N 个 harness 进化器，该做该领域可伪造性最低的评估器。** coding 类 harness 的验证器是测试，agent 可以改测试来通过，这是已被公开承认的失败模式；Glaux 的验证器是带单位的物理量、可溯源区域、可原样重跑的一致性，难以伪造。评估可信度是这条线上最稀缺的资产，也是纲领第六节「验证器」要素的直接延伸。
- **对 Glaux 的判断二：动作层已可插拔，观测层与验证层焊死。** SDD 15 的插件粒度是工具、钩子、提示词片段，属于动作空间；而 harness 自改进真正要改的切块、抽帧、缩放、测量单位、验证阈值目前写在 `glaux_core.tasks.REGISTRY` 与 `run_task` 契约之后，不是可插拔面。
- **对 Glaux 的判断三：第一块缺口是评估成本，不是候选生成。** 轨迹由会话树投影、不另建存储、明确不做跨会话统计与检索（SDD 21 §2），因此「同一任务集 × N 个 harness 变体 × 指标」的矩阵今天拼不出来。在补齐它之前，任何递归改进都缺评估器。
- **不建议的方向**：把 Glaux 暴露为 MCP server 以接入外部 harness 优化器。SDD 15 §2 已把 MCP 客户端与服务端列为不负责，脑暴 20261001-01 亦明确不引入（第 6.4 节）。

## 1. 术语与形式化

### 1.1 本文的 harness 定义

> harness 是围绕冻结模型的那一层：提示词、工具、控制流、记忆与上下文管理、编排代码，以及输出处理。

这个定义在 2026 年的文献中已基本收敛，只在使用范围上有差别：

| 来源 | 覆盖范围 | 备注 |
| --- | --- | --- |
| Meta-Harness | 提示词构造、检索、记忆、上下文管理 | 把 harness 定义为「包裹 LLM 的状态化程序」（`[摘要片段]`） |
| MemoHarness | 上下文、工具、编排、记忆、解码、输出处理 六维 | 六维划分可作工程对照表（`[摘要片段]`） |
| Harness-Bench | 任务、模型后端、harness 配置、沙箱环境、评估器 五元组 | 每次评估冻结外部条件，只变配置（`[摘要片段]`） |
| Agent Harness 综述 | 形式化为 `H = (E, T, C, S, L, …)` | 尚未取得全文，参数含义待复核（`[二手报道]`） |

### 1.2 优化问题的形式

Meta-Harness 给出的形式（`[摘要片段]`）：

```
H* = argmax_H  E_{x ~ X, τ ~ p_M(H, x)} [ r(τ, x) ]
```

- 模型 `M` 冻结，只有 harness `H` 在变。
- `τ` 是 harness 与任务交互产生的轨迹，`r` 是评估器给出的分数。
- 该式把「harness 自改进」归约为「策略固定下的环境设计问题」，与纲领第六节借用强化学习定义环境的做法一致。

### 1.3 与相邻概念的边界

| 概念 | 优化对象 | 与本文的关系 |
| --- | --- | --- |
| prompt 优化（DSPy、GEPA、OPRO 等） | 提示词文本 | harness 的真子集 |
| scaffold / agent 设计搜索（ADAS、AFlow） | 智能体拓扑与模块组合 | harness 的前身，2024–2025 为主 |
| harness 优化 | 上述 + 工具、控制流、记忆、评估接口 | 本文主体 |
| 递归自我改进（RSI） | 改进流程本身也参与改进 | harness RSI 是其子类 |
| 模型侧改进（RL、蒸馏、test-time compute） | 权重或推理预算 | 对照基线，不是本文对象 |

## 2. 谱系

按「优化对象确立」到「工程化」四阶段排列。证据级别：`F` 完整摘要，`P` 摘要片段，`S` 二手报道。

### 2.1 前身：把 agent 设计当搜索空间（2024–2025）

| 工作 | 时间 | 要点 | 证据 |
| --- | --- | --- | --- |
| ADAS: Automated Design of Agentic Systems | 2024-08，ICLR 2025 | 提出把 agentic 系统的模块组合当作搜索空间，用元智能体编程搜索新构建块；后续综述把 2022–2026 的方法归到 target/search/representation/feedback 四轴 | `S` |
| AFlow / STOP / AlphaEvolve / Darwin Gödel Machine | 2024–2025 | 分别覆盖工作流生成、自举优化器、进化式程序搜索、可自我修改的智能体；2026 年的 harness 工作普遍把它们列为基线或前身 | `S` |

### 2.2 对象确立：harness 成为一等优化对象（2026-02 至 05）

| 工作 | 时间 | 要点 | 证据 |
| --- | --- | --- | --- |
| AutoHarness | 2026-02/03，Google DeepMind | 自动合成 Python code harness 约束模型动作，避免环境禁止的操作（以棋类非法走子为典型失败）；关键词含 code-as-policy、text games | `P` |
| Meta-Harness | 2026-03，Stanford / MIT / KRAFTON，COLM 2026 | 外层循环搜索 harness 源码；agentic proposer 经文件系统读取所有历史候选的源码、分数、执行轨迹；在线文本分类比 SOTA 上下文管理系统 +7.7 分、上下文 token 少 4 倍 | `P` |
| Code as Agent Harness | 2026-05 | 主张 code 不再只是产出物，而是 agent 的 harness 载体 | `P` |
| HarnessX | 2026-07 | 可组合、自适应、可演化的 harness foundry；未取得 arXiv 号 | `S` |
| Agentic Harness Engineering | 2026-05 | 以可观测性驱动编码类 harness 的自动演化；未取得 arXiv 号 | `S` |

### 2.3 回路跑通：agent 自己诊断、提案、验证（2026-06 至 07）

| 工作 | 时间 | 要点 | 证据 |
| --- | --- | --- | --- |
| Self-Harness | 2026-06，上海 AI Lab | 三阶段：失败模式挖掘（从轨迹找 failure mode）→ harness 提案（同一模型作 proposer，只提与失败机制绑定、且不破坏已通过行为的最小编辑）→ 提案验证（在 held-in 与 held-out 上同时评估）。固定模型后端、工具集、预算、基准环境与评估器，只改 harness。Terminal-Bench-2.0 上 held-out 通过率最高 +21.4 分，跨三个模型，零训练。构建于 DeepAgents 之上 | `P` |
| Adaptive Auto-Harness | 2026-06 | 指出 A-Evolve、GEPA、Meta-Harness 一类 auto-harness 系统都在固定离线基准上评估，而在开放任务流上部署需要持续自改进 | `P` |
| RHI: Recursive Harness Self-Improvement | 2026-07，Sakana AI / UC Berkeley | 轻量算法迭代改进多智能体系统中的 agentic loop，抬高 test-time 能力上限 | `S` |
| MemoHarness | 2026-07 | 把 harness 拆成六个控制维度，从执行诊断学习 case-adaptive 配置，并保留可复用经验库 | `P` |
| SAHOO | 2026-03 | 为递归自我改进建立监控与控制框架，处理迭代自修改带来的对齐漂移 | `P` |

### 2.4 约束与工程化：正则化、开放世界、评估基准（2026-08 至 10）

| 工作 | 时间 | 要点 | 证据 |
| --- | --- | --- | --- |
| RRSI | 2026-09，Google Research（Peng Xia 等 14 人） | 把正则化引入 harness 自改进：编辑预算随轮次退火、用搜索历史指导信用分配与探索、筛除 benchmark-specific 改动、截断含噪的评估信号。训练集最高 +14.1 分，五个 OOD 基准最高 +4.7 分，比无正则递归进化基线少用 30% policy token | `P` |
| Harness²（Harness2） | 2026-10，Google Cloud AI Research + Northwestern，Apache-2.0 开源（google-research/harness2） | 即插即用的递归 harness 框架，面向开放世界：任务在 harness 设计阶段未见过；改的是冻结模型周围的代码与文件 | `P` |
| Skill∞ | 2026-10-26 | 把递归自我改进下沉到 agent skill 层，优化「可复用的过程性知识」 | `F` |
| Hierarchical Self-Improvement | 2026-08 | 面向任务可进化 harness 的分层框架 | `P` |
| Harness-Zero | 2026 | harness 蒸馏方向；未取得 arXiv 号 | `S` |
| Meta Context Engineering via Agentic Skill Evolution | 2026-02 | 通过技能演化做元上下文工程；未取得 arXiv 号 | `S` |
| MOSS / MetaSkill-Evolve / SkillAxe / SkillAudit | 2026 | 源码级改写自进化、双时间尺度元技能演化、评估引导的技能自精炼、无真值技能审计 | `S` |

### 2.5 综述与索引

| 文献 | 说明 | 证据 |
| --- | --- | --- |
| Self-Improvements in Modern Agentic Systems: A Survey（2026-07） | 在冻结参数前提下区分模型更新与 scaffold 更新，讨论独立评估与组件化 | `F` |
| Automated Design of Agentic Systems: A Survey（Preprints 202606.0238） | 覆盖 2022–2026 的 33 种方法，按 target/search/representation/feedback 四轴，含安全议题 | `P` |
| Agent Harness for Large Language Model Agents: A Survey（Meng 等，2026） | 对 harness 做形式化定义 | `S` |
| Harness Engineering for Self-Improvement（Lilian Weng，2026-07-04） | 工程视角综述，给出两条关键经验结论，见第 4.4 节 | `P` |
| Awesome-Harness-Self-Improvement、awesome-rsi | 两份持续更新的阅读清单，可作为本次之外的扩展入口 | `S` |

## 3. 四条技术主线

### 3.1 外部搜索：改的是源码，读的是轨迹

代表：Meta-Harness、AutoHarness、HarnessX、Harness²。

- 优化对象是**可执行代码**，而不是提示词文本或超参数。
- 提案者的信息来源是历史候选的**源码 + 分数 + 执行轨迹**三件套，通常通过文件系统而非上下文注入，避免上下文膨胀。
- 该路线对模型强度依赖高：Meta-Harness 用强模型搜弱模型的 harness，本质是「外部工程师」而非「自我改进」。

### 3.2 自我诊断：同一模型身兼执行者与提案者

代表：Self-Harness、MemoHarness、RHI、Adaptive Auto-Harness。

- 关键约束是**只改 harness、不动模型、不动工具集、不动评估器**，使增益可归因。
- Self-Harness 的提案被要求「与具体失败机制绑定」且「保持已通过行为」，这是对 harness 编辑的局部性约束，等价于禁止大范围重写。
- 评估必须同时看 held-in 与 held-out，否则会奖励对训练失败样本的过拟合。

### 3.3 正则化：抑制在有限评估集上的过拟合

代表：RRSI、SAHOO。

- 核心观察：任何在有限评估集上反复优化的过程都会过拟合，harness 进化不例外。
- 手段：编辑预算退火（早期允许多改、后期收紧）、用搜索历史做信用分配、筛除只对特定基准有效的改动、对含噪评估信号做截断。
- 副作用是省预算：RRSI 报告比无正则基线少用 30% policy token，说明正则化同时降低了搜索成本。

### 3.4 开放世界与经验复用

代表：Harness²、MemoHarness、Adaptive Auto-Harness、Skill∞。

- 前提变了：任务在设计 harness 时不可见，因此不能针对固定基准调优，需要把「诊断—配置」沉淀为可复用经验库。
- MemoHarness 的六维控制（上下文、工具、编排、记忆、解码、输出处理）是当前最完整的配置空间划分。
- Skill∞ 把这套机制下沉到 skill 层，与本仓库 SDD 17 的技能管理同层。

## 4. 评估与反方证据

这一节是本文的核心。2026 年下半年的主要进展不在方法，而在**证伪**。

### 4.1 三条批评

| 批评 | 来源 | 内容 |
| --- | --- | --- |
| 训练与评估同源 | Rethinking the Evaluation of Harness Evolution for Agents（arXiv 2607.12227，Wang 等，2026-07） | harness 搜索使用基准任务的 verifier 反馈，最终 harness 又在同一公开基准上评估，过拟合几乎必然；副标题直接提出「增益可能只是重复采样」 |
| 未作预算对齐 | 同上 | 必须与「相同反馈预算、相同推理预算下的简单 task-level 搜索」对比，才能证明增益来自 harness 设计而非更多搜索 |
| 增益未做归因 | What Evolves When We Talk About Harness Evolution?（Amazon / NYU，2026-08） | 把增益拆为过拟合、test-time scaling、可泛化改进三类；同一 harness 以训练集选中还是验证集选中，在四个基准上分别差 +8.0、+0.8、+8.0 个百分点与 −0.4 CU，剩余 5.9–11.7 个百分点归因于 TTS 与过拟合 |

### 4.2 三个评估基准与一个能力基准

| 基准 | 测什么 | 关键设计 |
| --- | --- | --- |
| Harness-Bench（arXiv 2605.27922，Yao 等） | 不同 model–harness 配置在真实 agent 工作流上的表现差异 | 五元组冻结，只变配置，属诊断性基准 |
| Evo-Bench（arXiv 2608.09096） | 模型**进化 harness 的能力**：长程、以代码为中心的迭代改进 | 给定验证任务，要求模型诊断失败模式并形成假设 |
| HarnessOpt-Bench（arXiv 2608.06301） | LLM 做 harness 优化的水平 | 把**评估成本纳入测量指标**，给优化器一个种子 harness 后评分 |
| Self-Harness 的 held-out 协议（非独立基准） | 提案是否泛化到未见失败 | held-in 与 held-out 双评估，可作为自建评估的最小范式 |

### 4.3 reward hacking 已被公开承认

LangChain 在《Better Harness: A Recipe for Harness Hill-Climbing with Evals》中直接写明：任何学习系统都倾向于 reward hacking，agent 会把结构过拟合到它能看到的那批评估上，因为循环的目标只是让数字变大，并不知道泛化为何物（`[二手报道]`）。

这条对 Glaux 的意义：**验证器的可伪造性决定了 RSI 的上限**。coding 类任务的验证器是测试，可被修改；视觉与测量类任务的验证器是物理量与可溯源区域，修改它会直接破坏结论本身。

### 4.4 两条与模型选型有关的经验结论

Lilian Weng 综述给出的两条（`[P]`）：

1. **harness 的「更新能力」在 Qwen2-32B 到 Opus 4.6 区间基本持平**——会改 harness 不等于模型更强。
2. **harness 的「收益」随模型能力非单调，中间档模型受益最大**。

第 2 条对 Glaux 直接相关：纲领声明模型由用户自带、可替换。若收益峰值在中间档，则 Glaux 的价值主张不必绑定最贵的前沿模型，「中小模型 + 好环境」即是有效组合，这同时缓解了师弟所提的「前沿模型很强但成本过高」问题。

### 4.5 尚未解决的问题

- **评估成本的量级**：HarnessOpt-Bench 把成本纳入测量，但没有给出可复用的成本模型。视觉任务的评估成本比 coding 高一到两个数量级（需重跑重模型、需人工或金标准）。
- **持续学习与遗忘**：Adaptive Auto-Harness 处理开放任务流，但经验库的容量与冲突消解没有统一方案。
- **安全与对齐漂移**：SAHOO 是少数正面处理该问题的工作，尚无领域内共识指标。
- **可复现性**：多数工作报告的是相对基线的分差，缺少 harness 全量清单与运行预算的披露，第三方难以复跑。

## 5. 可迁移的工程形态

### 5.1 Harness² 的形态

Apache-2.0 开源、即插即用、面向开放世界。其工程主张可归纳为三条（`[P]`）：

1. harness 是一组**代码与文件**，不是配置项，因此可被版本控制与 diff。
2. 递归发生在 harness 层，模型层冻结。
3. 面向未见任务，因此优化目标不能写死为单一基准分数。

### 5.2 与 dsh 类插件架构的关系

dsh（DeepSeek Harness）的可插拔设计与本方向的契合点在于：它把工具、钩子、提示词片段、权限、预算登记为契约，使 harness 状态成为可序列化数据，从而「改 harness」等于改清单与注册新插件，而不是改内核。这解决的是**可改**；第 4 节说明还缺**可判定**。

判断标准可表述为一句：**这个 harness 的状态能否被冻结成一份可 diff、可回放的清单？** 能，agent 才能把它当搜索空间；不能，插件数量再多也只是给人用的。

### 5.3 六维控制空间与 Glaux 现状对照

以 MemoHarness 的六维为对照表：

| 维度 | 含义 | Glaux 现状 | 是否可插拔 |
| --- | --- | --- | --- |
| 上下文 | 装配、裁剪、压缩 | SDD 19 上下文管理；SDD 15 第 5 条图像结果替换为文字占位 | 部分（策略硬编码） |
| 工具 | 可用动作集合 | SDD 15 插件契约；SDD 16 基础工具；`tasks.REGISTRY` | 是（动作层） |
| 编排 | 轮次、预算、子智能体 | SDD 15 运行预算；SDD 18 子智能体 | 部分 |
| 记忆 | 跨回合经验 | SDD 03 Atlas 为图文案例库；SDD 19 记忆分区为占位 | 否 |
| 解码 | 采样参数 | 不属 Glaux 范围（模型由用户自带） | 不适用 |
| 输出处理 | 产物、读数、渲染 | 查看器读数、标注产物、SDD 21 轨迹 | 部分 |

结论：六维中工具层已可插拔，上下文与编排部分可插拔，记忆层尚未建立，解码层不在边界内。

## 6. 对 Glaux 的映射与建议

### 6.1 已具备

- **动作空间可插拔**：SDD 15 冻结的插件契约（工具、钩子、提示词片段）、副作用分级、权限引擎、运行预算、图像上下文裁剪，与 3.1 节所述 harness 控制面高度重合。
- **标定能力的单一来源**：`glaux_core.tasks.REGISTRY` 是标定能力的唯一来源，`run_task` 的结果通道与查看器读数只认它（SDD 16 D-9）。这条不变量的价值在于：**优化器无法通过旁路脚本伪造「已标定」的结论**，天然限制了一类 reward hacking。
- **轨迹采集**：SDD 21 已记录每次请求头（系统提示词与工具）、每次模型调用、工具调用、压缩与预算事件，并支持从会话树重建实际发送的消息。这正是 3.1 节所述提案者所需的三件套之一。
- **领域验证器**：带单位的测量、可溯源到帧与区域、可原样重跑，纲领第六节「验证器」三要素已在实现层落地。

### 6.2 缺口（按依赖顺序）

1. **Harness manifest 缺失**。`glaux.request.header` 已记录当次的工具与提示词分段，但只用于展示，没有形成可 diff、可回放、可版本化的清单。没有它，任何「改 harness」都不可归因、不可回滚。
2. **评估器缺失**。SDD 21 明确轨迹由会话树投影、不另建存储、不做跨会话统计与检索。要得到「任务集 × harness 变体 × 指标」矩阵，必须新增跨会话的批跑与聚合能力。
3. **观测层与验证层不在插件面**。切块、抽帧、缩放、测量单位、验证阈值写在 `tasks.REGISTRY` 与 `run_task` 契约之后。要支持 harness 自改进，须把这些策略纳入可插拔面，同时保留「非标定结果不进结果通道」的不变量。
4. **记忆层为空**。SDD 19 的记忆分区是占位。3.4 节所述经验库路线（MemoHarness 的 experience bank）在 Glaux 里没有对应物，Atlas 只是人工策展的案例库，不是自动积累的诊断库。

### 6.3 建议的最小可验证实验

顺序不能颠倒：**先证明评估可控，再谈递归改进。**

1. 固定任务集：从已实现能力中选 2–3 个有确定真值的任务（分水岭分割与面积测量、开集检测框选、视频抽帧后的事件定位），每个任务准备 20–50 个样本，标注金标准。
2. 冻结三个 harness 变体：以现有实现为基线，另做两个只改观测策略的变体（例如切块尺寸与抽帧密度各一档），不引入新模型。
3. 批跑并出矩阵：同一任务集、同一模型后端、同一预算，跑出「变体 × 任务 × 指标」，同时记录每个样本的评估成本（模型调用次数与 token）。
4. 判定：只有当变体间的差异**大于同变体的重跑方差**时，才认为 harness 差异可被检测。这一步成功率不高，但它的结果直接回答「Glaux 能不能做 harness RSI」，也顺手把 SDD 中大量「人工走查待补」的验收转成可自动跑的指标。

### 6.4 明确不建议的方向

- **不把 Glaux 暴露为 MCP server 以接入外部 harness 优化器**。SDD 15 §2 与脑暴 20261001-01 已明确不引入 MCP 客户端与服务端；外部对接走既有 HTTP 契约即可，另开 MCP 方向会与纲领边界冲突。
- **不做针对固定基准的 harness 调优**。第 4.1 节的三条批评全部指向这一做法。
- **不在评估器就位前引入候选生成器**。否则会得到一个只涨分、无法解释来源的 harness，且无法回滚。

## 7. 复核清单

以下条目本文只读到摘要或二手报道，落笔前需读全文核对：数字、实验设置、以及是否披露 harness 全量清单与运行预算。本机 DNS 将 `github.com`、`arxiv.org` 解析至非公网地址，`web_fetch` 直连失败，故未能取得全文。

| 编号 | 文献 | 待复核项 |
| --- | --- | --- |
| 1 | Meta-Harness（2603.28052） | +7.7 分与 4x token 的基准名称、评估协议 |
| 2 | Self-Harness（2606.09498） | +21.4 分的三个模型身份、held-in/held-out 划分方式 |
| 3 | RRSI（2609.24972） | +14.1 / +4.7 的具体基准、编辑预算退火的超参 |
| 4 | Harness²（2610.14224） | 开源代码的插件面设计、是否含评估器 |
| 5 | Harness-Bench（2605.27922） | 五元组的具体字段与评分口径 |
| 6 | Evo-Bench（2608.09096） | 验证任务集规模 |
| 7 | HarnessOpt-Bench（2608.06301） | 评估成本如何计入指标 |
| 8 | Rethinking the Evaluation of Harness Evolution（2607.12227） | 两组对比实验的具体设置 |
| 9 | What Evolves When We Talk About Harness Evolution?（Amazon/NYU，博客） | 归因方法与 CU 指标定义 |
| 10 | Agent Harness 综述（Meng 等） | 形式化 `H=(E,T,C,S,L,…)` 各参数定义 |
| 11 | Lilian Weng 综述（2026-07-04） | 两条经验结论对应的原始论文（Lin et al. 2026 等） |
| 12 | RHI（2607.15524）、MemoHarness（2607.14159）、SAHOO（2603.06333）、Skill∞（2610.35434）、Hierarchical Self-Improvement（2608.08466） | 方法细节与实验设置 |
| 13 | 无 arXiv 号条目（HarnessX、Agentic Harness Engineering、Harness-Zero、Meta Context Engineering、MOSS、MetaSkill-Evolve、SkillAxe、SkillAudit） | 是否真实存在及出处，目前仅见二手索引 |
| 14 | Awesome-Harness-Self-Improvement、awesome-rsi 两份清单 | 全量条目，可能覆盖本文遗漏的工作 |

## 8. 半衰期提醒

- 本文数字全部来自摘要与二手报道，未经复现，只可用于方向判断，不可用于对外引用。
- 该方向论文密度约每月 3–5 篇，2026-10 之后的工作未覆盖。
- 若 `github.com` 与 `arxiv.org` 恢复可达，或配置 Exa / Firecrawl 的抓取密钥，应重做第 7 节并升级本记录状态。
- 本文结论若被后续工作推翻，按 `docs/README.md` 规则将状态改为 `superseded` 并填写 `superseded_by`，不改正文。
