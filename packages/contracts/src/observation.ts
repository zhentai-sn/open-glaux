import type { ObjectKind } from "./object.js";

/** 观测焦点与坐标空间契约（SDD 10 / SDD 22）。 */

export type CoordinateSpace = "view" | "pixel" | "physical";

export interface Index {
  z?: number | null;
  t?: number | null;
  level?: number | null;
}

export type Region =
  | { kind: "box"; x0: number; y0: number; x1: number; y1: number }
  | { kind: "column_window"; x0: number; x1: number }
  | { kind: "slice"; z: number }
  | {
      kind: "frame_range";
      t0: number;
      t1: number;
      seed?: { t: number; box: [number, number, number, number] };
    };

/** 当前观测焦点——画布状态唯一写入源，外部与内置智能体按协议读写。 */
export interface Focus {
  object_id: string;
  kind: ObjectKind;
  index: Index;
  region: Region | null;
}

export interface ReferenceFrame {
  object_id: string;
  index: Index;
  origin: [number, number];
  scale: number;
  width: number;
  height: number;
}

/** 叠加在看图结果上的标注图例项（SDD 22 §9.1）。 */
export interface OverlayEntry {
  tag: string;
  annotation_id: string;
  label: string;
  status: string;
  source: string;
}

export interface Observation {
  bytes: Uint8Array;
  mime: string;
  frame: ReferenceFrame;
  time_ms?: number;
  overlay?: OverlayEntry[];
}
