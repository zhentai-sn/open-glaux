import type { Index } from "./observation.js";

/** 统一标注与建议态状态机契约（SDD 04 / SDD 23）。 */

export type AnnotationStatus = "draft" | "confirmed" | "suggested" | "rejected";
export type AnnotationSource = "manual" | "model" | "agent";

export const ANNOTATION_STATUSES: readonly AnnotationStatus[] = [
  "draft",
  "confirmed",
  "suggested",
  "rejected",
] as const;

export type AnnotationPrimitive =
  | { kind: "bbox"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "polyline"; closed: true; points: number[][] }
  | { kind: "mask"; ref: string };

/** 单位为轴单位（`px` / `mm` / `um`），面积单位为其平方（`px2` 等）。 */
export interface AnnotationMeasures {
  area: number;
  perimeter?: number;
  unit: string;
  area_unit: string;
}

export interface Annotation {
  id: string;
  image_id: string;
  index?: Index;
  primitive: AnnotationPrimitive;
  label: string;
  label_id?: string | null;
  label_color?: string | null;
  class_id?: number | null;
  status: AnnotationStatus;
  source: AnnotationSource;
  seq: number;
  measures?: AnnotationMeasures | null;
  created_at?: string;
  updated_at?: string;
}

export interface Label {
  id: string;
  scope: string;
  name: string;
  color: string;
  description: string;
  sort: number;
  seq: number;
  count: number;
}

export interface SummaryGroup {
  kind: "catalog" | "uncatalogued" | "unlabeled";
  label_id: string | null;
  name: string;
  color: string | null;
  count: number;
  area: number;
  suggested: number;
}

export interface AnnotationSummary {
  image_id: string;
  unit: string;
  area_unit: string;
  groups: SummaryGroup[];
  total: { count: number; area: number; suggested: number };
}

export interface AnnotationInput {
  image_id: string;
  index?: Index;
  primitive: AnnotationPrimitive | { kind: "mask" };
  mask_png_b64?: string;
  label?: string;
  label_id?: string;
  class_id?: number | null;
}

export function isAnnotationStatus(value: unknown): value is AnnotationStatus {
  return typeof value === "string" && (ANNOTATION_STATUSES as readonly string[]).includes(value);
}
