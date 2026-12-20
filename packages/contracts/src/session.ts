/** 会话、权限、消息与多模态证据共享契约（SDD 00 / SDD 11 / SDD 15）。 */

export const SESSION_STATUSES = ["active", "archived"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const PERMISSION_MODES = [
  "observe",
  "suggest",
  "controlled",
  "autonomous",
] as const;
export type PermissionMode = (typeof PERMISSION_MODES)[number];

export type SessionPhase = "idle" | "running" | "stopping" | "compacting" | "error";

export const TOOL_EFFECTS = [
  "read",
  "annotate",
  "compute",
  "egress",
  "write",
  "exec",
  "delegate",
] as const;
export type ToolEffect = (typeof TOOL_EFFECTS)[number];

export type RunOutcome = "completed" | "aborted" | "failed" | "budget_exceeded";

export const THINKING_LEVELS = ["off", "low", "medium", "high"] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];

export interface ContextUsage {
  tokens: number;
  context_window?: number;
  ratio?: number;
}

export type TranscriptBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown> };

export type TranscriptMessage =
  | { role: "user"; content: string | TranscriptBlock[]; at?: number }
  | { role: "assistant"; content: TranscriptBlock[]; at?: number }
  | {
      role: "toolResult";
      toolCallId: string;
      toolName: string;
      content: TranscriptBlock[];
      at?: number;
      details?: unknown;
      isError: boolean;
      duration_ms?: number;
      blocked?: true;
      waited_ms?: number;
    };

export interface InteractionRequest {
  request_id: string;
  session_id: string;
  command_id: string;
  kind: "permission" | "question";
  created_at: string;
  expires_at: string;
  permission?: {
    tool_call_id: string;
    tool_name: string;
    effect: ToolEffect;
    args_summary: string;
    grant_options: ("once" | "session" | "always")[];
  };
  question?: { question: string; options: string[]; allow_free_text: boolean };
  origin?: { subagent: string };
  tool_call_id?: string;
}

export interface RuntimeWarning {
  code: string;
  message: string;
  path?: string;
}

export interface VideoInterval {
  start_ms: number;
  end_ms: number;
}

export interface ClipObservation {
  observation_id: string;
  object_id: string;
  source_sha256: string;
  requested_interval: VideoInterval;
  actual_interval: VideoInterval;
  mime: "video/mp4";
  clip_sha256: string;
  encoding: Record<string, unknown>;
  fps: 0.5 | 2 | 5;
}

export interface EvidenceRef {
  observation_id: string;
  kind: "visual" | "audio" | "av";
  source_interval: VideoInterval;
  frame_time_ms?: number;
  region?: { kind: "box"; x0: number; y0: number; x1: number; y1: number };
}

export interface VideoAnswer {
  object_id: string;
  claims: { text: string; evidence: EvidenceRef[] }[];
  unanswered: string[];
}

export interface VideoAnswerRecord {
  command_id: string;
  answer: VideoAnswer;
}

export interface AtlasReferencedPayload {
  trace_id: string;
  candidate_ids: string[];
  selected_ids: string[];
  excluded_by_egress: number;
  snapshots: { exemplar_id: string; caption: string; tags: string[] }[];
}

export interface PromptImage {
  data: string;
  mime_type: string;
}

export const PROMPT_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

export const MAX_PROMPT_IMAGE_BASE64 = 12 * 1024 * 1024;
export const MAX_PROMPT_IMAGES = 6;
export const MAX_PROMPT_IMAGES_TOTAL_BASE64 = 24 * 1024 * 1024;
