// 前端侧的契约类型——共享领域与协议类型统一来自 @glaux/contracts（SDD 02-B），其余镜像 apps/backend/app/schemas.py。
import type {
  Annotation,
  AnnotationInput,
  AnnotationMeasures,
  AnnotationPrimitive,
  AnnotationSource,
  AnnotationStatus,
  AnnotationSummary,
  Axis,
  AxisName,
  Calibration,
  DataSource,
  DataSourceOrigin,
  DataSourceStatus,
  Focus,
  Index,
  Label,
  MethodRef,
  Modality,
  ObjectContext,
  ObjectKind,
  ObjectMeta,
  ReferenceFrame,
  Region,
  Stream,
  SummaryGroup,
  TaskType,
} from "@glaux/contracts";

export type {
  Annotation,
  AnnotationInput,
  AnnotationMeasures,
  AnnotationPrimitive,
  AnnotationSource,
  AnnotationStatus,
  AnnotationSummary,
  Axis,
  AxisName,
  Calibration,
  DataSource,
  DataSourceOrigin,
  DataSourceStatus,
  Focus,
  Index,
  Label,
  MethodRef,
  Modality,
  ObjectContext,
  ObjectKind,
  ObjectMeta,
  ReferenceFrame,
  Region,
  Stream,
  SummaryGroup,
  TaskType,
};

export interface TaskSpec {
  task: TaskType;
  /** 字段名保留，语义为对象 id（D-8）。 */
  image_id?: string | null;
  method?: string | null;
  calibration?: Calibration | null;
  region?: Region | null;
}

/** `/objects/{id}/edits` 请求体（SDD 10 §5.2）。 */
export interface EditRequest {
  task: TaskType;
  method: string;
  base_seq: number;
  ops: { index: Index; class_id: number; mode: "paint" | "erase"; mask_png: string }[];
}

export interface ModelInfo {
  id: string;
  pub: string;
  desc: string;
  active: boolean;
  backend: string;
  modality: Modality;
}

// 能力清单（「插件市场」·§5）——把模型/数据集/skill/连接器/MCP/知识库按环境四要素收成一套（layer 取值沿用 representation/action/verification/memory）。
export type CapabilityLayer = "representation" | "action" | "verification" | "memory";
export type CapabilityStatus = "active" | "installed" | "planned";

export interface Capability {
  id: string;
  kind: string; // model | adapter | skill | mcp | dataset | connector | reference_method | calibration_source | knowledge_base | correction_store
  layer: CapabilityLayer;
  name: string;
  provider: string;
  license: string;
  status: CapabilityStatus;
  isolation: string;
  desc: string;
  tasks: string[];
}

// --- 数据源（注册表 · 文件夹导入）——类型已收口至 @glaux/contracts ---------------

// --- 项目与目录浏览（SDD 13 §9.1） -------------------------------------------

/** 目录选择器中的一个目录；``path`` 是后端 POSIX 路径，``display_path`` 是界面显示写法。 */
export interface DirEntry {
  name: string;
  path: string;
  display_path: string;
  has_children: boolean;
}

export interface DirListing {
  path: string;
  display_path: string;
  parent: string | null;
  entries: DirEntry[];
}

/** 项目内一层条目；``modality`` 只按后缀判定，``object_id`` 是已登记目录下的提示值，打开时仍完整校验。 */
export interface ProjectEntry {
  name: string;
  path: string;
  type: "dir" | "file";
  modality: Modality | null;
  object_id: string | null;
}

export interface ProjectEntries {
  path: string;
  entries: ProjectEntry[];
  total: number;
}

/** SDD 14 §9.1：项目内文本文件的一段（按行区间与字节上限读取）。 */
export interface ProjectText {
  path: string;
  name: string;
  size: number;
  encoding: "utf-8" | "utf-8-sig" | "utf-16" | "gb18030";
  start_line: number;
  /** 未读到任何行时为 start_line - 1。 */
  end_line: number;
  /** 换行已统一为 \n，不含行号。 */
  text: string;
  eof: boolean;
  /** 仅 eof 为真时给出。 */
  total_lines: number | null;
  /** 最后一行因字节上限被截断（§7.2 规则 5）。 */
  line_truncated: boolean;
}

/** SDD 14 §9.3：会话正在预览的文档；项目由会话绑定决定，不重复存。 */
export interface DocumentRef {
  path: string;
}

export interface ProjectView {
  id: string;
  name: string;
  path: string;
  display_path: string;
  created_at: string;
  status: "ok" | "missing";
}

// --- 浏览器图像上传（SDD 08 §9.2） ------------------------------------------

/** 被拒原因；与后端 enum 同集合。 */
export type UploadRejectReason = "unsupported_type" | "too_large" | "corrupt" | "unsupported_codec" | "duration_exceeded";

export interface UploadAccepted {
  id: string;
  /** 客户端原始文件名，仅用于回显——它不参与任何路径与 ID（后端 D-7）。 */
  filename: string;
  bytes: number;
}

export interface UploadRejected {
  filename: string;
  reason: UploadRejectReason;
}

export interface UploadResult {
  source: DataSource;
  accepted: UploadAccepted[];
  rejected: UploadRejected[];
}

// --- 胎儿头围（HC，闭合轮廓模态） ------------------------------------------

// --- VLM 连接（前端 store 用；探测结果类型见 agent/runtime/types.ts）-----------------------

export type VlmProvider = "deepseek" | "openai_compatible" | "anthropic" | "opencode";

export interface VlmModelInfo {
  id: string;
  vision: "yes" | "no" | "unknown";
  /** 上游自报的上下文窗口 / 最大输出；探不到即缺省，选中时回退默认值（SDD 00 §4）。 */
  context_window?: number;
  max_tokens?: number;
}

// --- 统一信封（多模态·P2）——镜像 glaux_core.contracts + /task/* 端点 ---------

export interface Measure {
  value: number;
  unit: string;
  label_en: string;
  label_zh: string;
}

/** 任务产物里的标定结果（镜像 calibration_to_dict），与对象的 ``Calibration`` 不同物。 */
export interface CalibrationResult {
  cf: number;
  source: string;
  provenance: Record<string, unknown>;
}

/** 带类型的几何原语（前端泛型渲染 / 编辑）——kind 判别，镜像 primitive_to_dict。 */
export type Primitive =
  | { kind: "polyline"; id: string; role: string; points: number[][]; closed: boolean }
  | { kind: "ellipse"; id: string; role: string; cx: number; cy: number; a: number; b: number; theta: number }
  | { kind: "mask"; id: string; role: string; ref: string }
  /** SDD 04：轴对齐包围框（通用标注）。镜像 glaux_core.contracts.Bbox。 */
  | { kind: "bbox"; id: string; role: string; x0: number; y0: number; x1: number; y1: number }
  | {
      /** P6：3D 体掩膜（CT labelmap，多类器官，顶层一体）。镜像 glaux_core.contracts.VolumeMask。 */
      kind: "volume_mask";
      id: string;
      ref: string;
      classes: ClassSpec[];
      raw_ref?: string | null;
    }
  | {
      /** P7：点集（病理核检测质心，多类）。镜像 glaux_core.contracts.PointSet。坐标为 level-0 px。 */
      kind: "point_set";
      id: string;
      role: string;
      points: number[][];
      point_class_ids: number[];
      classes: ClassSpec[];
      roi?: number[] | null;
    };

/** VolumeMask 的一个器官类（P6）——颜色/双语标签/是否可量。 */
export interface ClassSpec {
  class_id: number;
  role: string;
  label: Bilingual;
  color: string;
  measurable: boolean;
}

/** 驱动层产物——度量字典 + 待绘几何 + 标定 + provenance（POST /task/run）。 */
export interface TaskOutput {
  task: TaskType;
  metrics: Record<string, Measure>;
  primitives: Primitive[];
  calibration: CalibrationResult;
  provenance: Record<string, unknown>;
}

/** 拖动重测结果（POST /task/measure）。 */
export interface MeasurementResult {
  metrics: Record<string, Measure>;
  calibration: CalibrationResult;
  overlays: Primitive[];
}

// --- 任务注册表视图（GET /tasks）——前端渲染切换器/工具/度量的单一真相源 -------

export interface Bilingual {
  en: string;
  zh: string;
}

export interface TaskMetricDef {
  key: string;
  unit: string;
  label: Bilingual;
}

/** SDD 04 §9.3：工具条动作段的一次性命令。 */
export type TaskAction = "rerun" | "verify";

export interface TaskOverlaySpec {
  role: string;
  color: string;
  editable: boolean;
}

export interface TaskView {
  task: TaskType;
  adapter_kind: string;
  modality: Modality;
  label: Bilingual;
  default_method: string;
  metrics: TaskMetricDef[];
  overlays: TaskOverlaySpec[];
  /** SDD 04 §9.3：该任务启用的模式工具（bbox / polygon / brush / wall）；wsi 无 brush。 */
  capabilities: string[];
  /** SDD 04 §9.3：任务动作（rerun / verify）。 */
  actions: TaskAction[];
  /** SDD 04：标注落库后的任务联动钩子（如 WSI bbox → run_task）；无则 null。 */
  on_commit?: Record<string, { action: string }> | null;
  /** SDD 10：任务接受的几何族（run_task 门控，D-13）。 */
  object_kinds: ObjectKind[];
  /** SDD 10：打开对象时的触发策略；无 TaskView 的模态按 manual（D-18）。 */
  trigger: "on_open" | "on_region" | "manual";
  classes?: ClassSpec[];
}

// --- 统一标注（SDD 04 / SDD 23）——核心标注类型已收口至 @glaux/contracts ------

/** POST /annotations 响应——hook_result/hook_error 为 on_commit 钩子产物（SDD 04 §7.3）。 */
export interface AnnotationCreated {
  annotation: Annotation;
  hook_result?: TaskOutput | null;
  hook_error?: string | null;
}

/** SDD 25 §9.4：可选模型组件（pack）的对外状态。 */
export type PackStatus = "absent" | "installing" | "ready" | "failed" | "uninstalling";

export interface PackRow {
  id: string;
  type: "runtime" | "model";
  depends_on: string | null;
  display_name: string;
  description: string;
  license: string;
  bytes: number;
  status: PackStatus;
  dependency_ready: boolean;
  error: string | null;
}

export interface PackProgress {
  id: string;
  status: PackStatus;
  phase: string | null;
  bytes_done: number;
  bytes_total: number;
  updated_at: string | null;
  error: string | null;
  queue_position: number | null;
}
