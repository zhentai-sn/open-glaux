/** 视觉对象与数据源契约（SDD 10 §9.1）——镜像 apps/backend/app/schemas.py。 */

export type TaskType = string;
export type Modality = string;

/** kind = 几何族（引擎/解码/校验的分派键）；modality = 数据集路由键，二者不互换。 */
export type ObjectKind = "image" | "volume" | "slide" | "video";

export type AxisName = "x" | "y" | "z" | "t" | "level";

export interface Axis {
  name: AxisName;
  size: number;
  spacing?: number | null;
  unit?: string;
}

/** 开放集物理标定结构：已知 kind 按规范渲染，未知 kind 回显 source。 */
export interface Calibration {
  kind: "mm_per_px" | "voxel_mm" | "mpp_um" | "time_base" | (string & {});
  value: unknown;
  source: string;
  provenance?: Record<string, unknown>;
}

/** 与 axes 正交的附加流声明（如视频伴随音轨）。 */
export interface Stream {
  kind: "audio" | (string & {});
  sample_rate?: number | null;
  channels?: number | null;
  duration_ms?: number | null;
  codec?: string | null;
}

export interface MethodRef {
  name: string;
  role: "gold" | "agent" | "reference";
}

export interface ObjectContext {
  id: string;
  kind: ObjectKind;
  axes: Axis[];
  calibration: Calibration | null;
}

export interface ObjectMeta extends ObjectContext {
  modality: Modality;
  source_id: string;
  display_name: string;
  /** 后端下发的 URL 模板；消费端不自行拼装路径。 */
  resources: { frame: string; raw?: string; tiles?: string; audio?: string; clip?: string };
  streams: Stream[];
  methods: MethodRef[];
  meta: Record<string, unknown>;
}

export type DataSourceOrigin = "builtin" | "imported" | "connector" | "project";
export type DataSourceStatus = "active" | "needs_calibration" | "empty" | "planned";

export interface DataSource {
  id: string;
  name: string;
  modality: Modality;
  root: string;
  origin: DataSourceOrigin;
  calibration: Record<string, unknown>;
  status: DataSourceStatus;
  kind: ObjectKind;
  label: string;
  label_key: string;
  importable: string[];
  default_capabilities: string[];
  project_id?: string | null;
}

export const OBJECT_KINDS: readonly ObjectKind[] = ["image", "volume", "slide", "video"] as const;

export function isObjectKind(value: unknown): value is ObjectKind {
  return typeof value === "string" && (OBJECT_KINDS as readonly string[]).includes(value);
}
