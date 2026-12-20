import type { Focus, Index, Region } from "./observation.js";

/**
 * 画布控制协议预留契约（SDD 02-B §4.2 / L3-A 智能体适配层与 L3-B 前端画布共享）。
 *
 * 外部智能体（经 MCP Server）与内置 Glaux Agent 通过本协议驱动查看器焦点与叠加层同步。
 */

export const CANVAS_PROTOCOL_VERSION = "0.1" as const;

export type CanvasFocusCommand =
  | {
      type: "canvas.open_object";
      object_id: string;
      index?: Index;
      region?: Region | null;
    }
  | {
      type: "canvas.set_focus";
      focus: Focus;
    }
  | {
      type: "canvas.highlight_annotation";
      annotation_id: string;
      pan_to?: boolean;
    };

export type CanvasOverlayEvent =
  | {
      type: "canvas.focus_changed";
      focus: Focus | null;
      at: string;
    }
  | {
      type: "canvas.annotations_updated";
      object_id: string;
      annotation_ids: string[];
      at: string;
    }
  | {
      type: "canvas.task_result_ready";
      object_id: string;
      task: string;
      at: string;
    };
