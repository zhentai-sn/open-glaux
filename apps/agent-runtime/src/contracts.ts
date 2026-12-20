import type { AgentMessage } from "@earendil-works/pi-agent-core";
import {
  MAX_PROMPT_IMAGES,
  MAX_PROMPT_IMAGES_TOTAL_BASE64,
  MAX_PROMPT_IMAGE_BASE64,
  PERMISSION_MODES,
  PROMPT_IMAGE_MIME_TYPES,
  SESSION_STATUSES,
  THINKING_LEVELS,
} from "@glaux/contracts";
import type {
  AtlasReferencedPayload,
  Axis,
  AxisName,
  Calibration,
  ClipObservation,
  ContextUsage,
  EvidenceRef,
  Focus,
  Index,
  InteractionRequest,
  ObjectContext,
  ObjectKind,
  Observation,
  OverlayEntry,
  PermissionMode,
  PromptImage,
  ReferenceFrame,
  Region,
  RunOutcome,
  RuntimeWarning,
  SessionPhase,
  SessionStatus,
  ThinkingLevel,
  TranscriptBlock,
  TranscriptMessage,
  VideoAnswer,
  VideoAnswerRecord,
  VideoInterval,
} from "@glaux/contracts";
import type { HarnessTool, HarnessToolContext } from "./pi/harness-registry.js";

export {
  MAX_PROMPT_IMAGES,
  MAX_PROMPT_IMAGES_TOTAL_BASE64,
  MAX_PROMPT_IMAGE_BASE64,
  PERMISSION_MODES,
  PROMPT_IMAGE_MIME_TYPES,
  SESSION_STATUSES,
  THINKING_LEVELS,
};
export type {
  AtlasReferencedPayload,
  Axis,
  AxisName,
  Calibration,
  ClipObservation,
  ContextUsage,
  EvidenceRef,
  Focus,
  Index,
  InteractionRequest,
  ObjectContext,
  ObjectKind,
  Observation,
  OverlayEntry,
  PermissionMode,
  PromptImage,
  ReferenceFrame,
  Region,
  RunOutcome,
  RuntimeWarning,
  SessionPhase,
  SessionStatus,
  ThinkingLevel,
  TranscriptBlock,
  TranscriptMessage,
  VideoAnswer,
  VideoAnswerRecord,
  VideoInterval,
};

export interface GlauxSessionMeta {
  session_id: string;
  title: string;
  status: SessionStatus;
  permission_mode: PermissionMode;
  created_at: string;
  updated_at: string;
  /**
   * 置顶（SDD 13 §7.4 规则 12）：置顶会话排在自己项目组的最前，随 companion 表持久化。
   * 与归档正交：归档态也能置顶，恢复到进行中后仍排在前面。
   */
  pinned: boolean;
  /**
   * 会话绑定的项目（SDD 13 §7.6）；来自 Pi 会话 `metadata.glaux_project_id`，`null` 为未归属。
   * 创建时写入、不可改；不进 companion 表（SDD 00 D-018、D-023）。
   */
  project_id: string | null;
}

/** companion 表 `glaux_session_meta` 的一行（SDD 00 §9.1）：不含 Pi 侧持有的 `project_id`。 */
export type GlauxMetaRecord = Omit<GlauxSessionMeta, "project_id">;

export interface SessionView extends GlauxSessionMeta {
  provider: string | null;
  model: string | null;
  phase: SessionPhase;
  messages: TranscriptMessage[];
  video_answers?: VideoAnswerRecord[];
  video_observations?: ClipObservation[];
  context_usage: ContextUsage | null;
  pending_interactions: InteractionRequest[];
  warnings: RuntimeWarning[];
}

export type SessionListItem = Omit<
  SessionView,
  "messages" | "video_answers" | "video_observations" | "pending_interactions" | "warnings"
>;

export interface RunBudgetStats {
  turns: number;
  elapsed_ms: number;
  exhausted: boolean;
}

export interface CreateSessionInput {
  session_id: string;
  title?: string;
  permission_mode?: PermissionMode;
  /** 缺省或 `null` 为未归属；agent-runtime 不校验项目是否已登记（SDD 13 §7.6 规则 5）。 */
  project_id?: string | null;
}

export interface PatchSessionInput {
  title?: string;
  status?: SessionStatus;
  permission_mode?: PermissionMode;
  pinned?: boolean;
  provider?: string;
  model?: string;
}

export interface ConnectionInput {
  provider: string;
  model: string;
  base_url?: string;
  context_window?: number;
  max_tokens?: number;
  credential?: string;
  /**
   * 模型是否具备视觉输入（前端由 /connection/models 的 vision 判定填入；Atlas describe 恒为 true）。
   *
   * 2026-08-20 更正：此前注释称"用户消息中的图像块无条件转换"，与 pi-ai 实际行为不符。
   * `transformMessages` → `downgradeUnsupportedImages` 在 `model.input` 不含 `"image"` 时，
   * 会把**用户消息和工具结果里的图像一并**替换成 `(image omitted: model does not support images)`
   * 文本占位——不报错、不提示。因此凡是要发图的连接都必须显式带上 `vision: true`，
   * 否则模型收到的只是一句"图已省略"，表现为"能对话但读不懂图"。
   */
  vision?: boolean;
  media_adapter?: "qwen-omni";
  /**
   * 推理档位（SDD 00 §4）：`off` 不下发任何 thinking 参数，其余档位映射为 pi 的
   * `ThinkingLevel`，由 provider 转成 `reasoning_effort` 或 thinking 预算。
   */
  thinking_level?: ThinkingLevel;
}

export interface ToolProvider {
  name: string;
  /** `project`：只对绑定了项目的会话挂载（SDD 13 §7.3 规则 1）。 */
  requires: { vision?: boolean; egress?: boolean; runtime?: boolean; project?: true; /** 依赖的可选组件 id（SDD 25 §7.8）；未就绪时该工具不挂载。 */ pack?: string };
  supports(focus: Focus | undefined): boolean;
  create(context: HarnessToolContext): HarnessTool;
  promptFragment(context: HarnessToolContext): string;
}

/** 前端随 prompt 下发的当前观测焦点；四个旧字段只作 W5～W6 过渡输入。 */
export interface ViewerContext {
  collection?: string;
  task?: string;
  method?: string;
  object?: ObjectContext;
  focus?: Focus;
}

import type { PromptLang } from "./i18n/prompt-lang.js";

export type TransportCommand =
  | {
      command_id: string;
      type: "prompt";
      content: string;
      images?: PromptImage[];
      connection: ConnectionInput;
      viewer?: ViewerContext;
      /** 显式调用的 Skill（SDD 17 §7.4）；与 `template` 互斥。 */
      skill?: string;
      /** 显式调用的提示词模板；`args` 按 pi `parseCommandArgs` 解析。 */
      template?: { name: string; args: string };
      /** 系统提示词与工具定义的语言（SDD 20 §7.1）；缺省英文。 */
      lang?: PromptLang;
    }
  | {
      command_id: string;
      type: "regenerate";
      connection: ConnectionInput;
      viewer?: ViewerContext;
      lang?: PromptLang;
    }
  | {
      command_id: string;
      type: "abort";
    };

export interface SafeErrorBody {
  error: {
    code: string;
    message: string;
    trace_id: string;
  };
}

export type TransportEvent =
  | {
      event: "snapshot";
      data: SessionView;
    }
  | {
      event: "message.delta";
      data: { session_id: string; command_id: string; message: TranscriptMessage };
    }
  | {
      event: "message.end";
      data: { session_id: string; command_id: string };
    }
  | {
      /** SDD 18 §9.4：子智能体运行中的进度；`tool_call_id` 为主智能体 `agent` 调用的标识。 */
      event: "subagent.progress";
      data: { session_id: string; command_id: string; tool_call_id: string; turns: number; tool_name?: string };
    }
  | {
      event: "tool.start";
      data: { session_id: string; command_id: string; tool_call_id: string; tool_name: string; args: unknown };
    }
  | {
      event: "tool.end";
      data: {
        session_id: string;
        command_id: string;
        tool_call_id: string;
        tool_name: string;
        is_error: boolean;
        /** 被插件拦截、未执行（权限拒绝、越界、预算用尽）。 */
        blocked?: true;
        /** 该调用等待用户回复（审批、`ask_user`）的时长；无等待时不出现。 */
        waited_ms?: number;
        details: unknown;
        /** 出错时工具结果的文本（≤ 2000 字符），供前端显示拒绝或失败理由。 */
        error_text?: string;
      };
    }
  | {
      event: "interaction.request";
      data: InteractionRequest;
    }
  | {
      event: "interaction.resolved";
      data: { session_id: string; request_id: string; outcome: "answered" | "expired" | "cancelled" };
    }
  | {
      event: "context.compacted";
      data: { session_id: string };
    }
  | {
      event: "run.settled";
      data: { session_id: string; command_id: string; outcome: RunOutcome; budget: RunBudgetStats };
    }
  | {
      event: "video.answer";
      data: { session_id: string; command_id: string; answer: VideoAnswer };
    }
  | {
      event: "adapter.error";
      data: {
        session_id: string;
        command_id?: string;
        code: string;
        message: string;
        trace_id: string;
      };
    };

// ---------------------------------------------------------------------------
// SDD 21 运行轨迹
// ---------------------------------------------------------------------------

/** 模型返回的用量（pi-ai `Usage` 的子集，SDD 21 §7.4 规则 2）。 */
export interface TrajectoryUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  reasoning?: number;
  /** 供应商目录给出的单价换算出的费用；端点未定价时为 0（SDD 21 §9.5）。 */
  cost?: number;
}

/**
 * 会话统计（SDD 21 §9.5）：输入区上下文面板的会话级合计。
 * 直接扫会话分支的审计条目得出，不经轨迹投影，故不带正文。
 */
/** 一轮（一次命令）的用量与身份（SDD 21 §9.5）：对话流按轮显示「本轮用量」。 */
export interface TurnStats {
  /** 命令受理时间；历史遗留轮次取第一条消息的时间。 */
  started_at: number | null;
  ended_at: number | null;
  provider: string | null;
  model: string | null;
  usage: TrajectoryUsage;
  model_calls: number;
  tool_calls: number;
}

export interface SessionStats {
  model_calls: number;
  tool_calls: number;
  /** 按时间顺序的逐轮统计；下标与「第 N 条 user 消息」对应。 */
  turns: TurnStats[];
  usage: TrajectoryUsage;
  /** 各次模型调用时长之和（毫秒），含首 token 等待。 */
  model_ms: number;
  /** 工具执行时长之和（毫秒），已扣除等待用户回复的时间。 */
  tool_ms: number;
  first_token_avg_ms: number | null;
  output_tps: number | null;
  cache_hit_ratio: number | null;
  context: {
    /** 系统提示词 + 工具定义 + 对话消息的估算合计。 */
    tokens: number;
    window: number | null;
    system: number;
    tools: number;
    messages: number;
  } | null;
}

export type TrajectoryBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; text: string }
  | { type: "image"; mimeType: string; bytes: number }
  | { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown> };

export interface TrajectorySegment {
  kind: "base" | "plugin" | "instructions" | "skills" | "viewer";
  plugin?: string;
  scope?: "user" | "project";
  text: string;
  est_tokens: number;
}

export interface TrajectoryTool {
  name: string;
  plugin: string;
  effect: string;
  description: string;
  parameters: unknown;
  est_tokens: number;
}

export interface RequestHeaderBody {
  prompt: string;
  segments: TrajectorySegment[];
  tools: TrajectoryTool[];
  est_tokens: { prompt: number; tools: number };
}

/** 会话条目 `glaux.request.header` 的数据（SDD 21 §9.1）。 */
export interface RequestHeaderEntry {
  command_id: string;
  hash: string;
  provider: string;
  model: string;
  context_window: number;
  lang: string;
  permission_mode: string;
  body?: RequestHeaderBody;
}

/** 会话条目 `glaux.model.call` 的数据（SDD 21 §9.2）。 */
export interface ModelCallEntry {
  command_id: string;
  step: number;
  started_at: number;
  first_token_ms?: number;
  duration_ms: number;
  request: {
    message_count: number;
    pruned_images: number;
    injected: { role: "user"; text: string }[];
    est_tokens: { messages: number };
  };
}

interface TrajectoryItemBase {
  item_id: string;
  at: number;
}

export type TrajectoryItem =
  | (TrajectoryItemBase & { kind: "user"; content: TrajectoryBlock[] })
  | (TrajectoryItemBase & {
      kind: "header";
      hash: string;
      provider: string;
      model: string;
      context_window: number;
      lang: string;
      permission_mode: string;
      changed: "initial" | "same" | "changed";
    })
  | (TrajectoryItemBase & {
      kind: "model";
      step: number;
      content: TrajectoryBlock[];
      stop_reason: string;
      error_message?: string;
      usage: TrajectoryUsage;
      timing?: { started_at: number; first_token_ms?: number; duration_ms: number };
      request?: {
        message_count: number;
        pruned_images: number;
        injected_count: number;
        est_tokens: { system: number; tools: number; messages: number };
      };
    })
  | (TrajectoryItemBase & {
      kind: "tool";
      tool_call_id: string;
      name: string;
      arguments: Record<string, unknown>;
      result: TrajectoryBlock[];
      is_error: boolean;
      blocked: boolean;
      duration_ms?: number;
      waited_ms?: number;
      subagent?: {
        subagent_type: string;
        description: string;
        outcome: string;
        turns: number;
        transcript: TranscriptMessage[];
      };
    })
  | (TrajectoryItemBase & {
      kind: "compaction";
      tokens_before: number;
      summary: string;
      summary_est_tokens: number;
      kept: { count: number; est_tokens: number };
      usage?: TrajectoryUsage;
    })
  | (TrajectoryItemBase & {
      kind: "notice";
      type: "budget" | "permission" | "model_change";
      /** 原条目的数据，由前端按 `type` 格式化（界面双语）。 */
      data: Record<string, unknown>;
    });

export interface TrajectoryTurn {
  index: number;
  command_id?: string;
  command_type?: string;
  started_at?: number;
  ended_at?: number;
  outcome: RunOutcome | "running" | "unknown";
  items: TrajectoryItem[];
}

export interface Trajectory {
  session_id: string;
  turns: TrajectoryTurn[];
  headers: Record<string, RequestHeaderBody>;
  totals: {
    turns: number;
    model_calls: number;
    tool_calls: number;
    usage: { input: number; output: number; cache_read: number; cache_write: number; cost: number };
  };
}

export interface RequestContextMessage {
  role: "user" | "assistant" | "toolResult" | "compactionSummary" | "branchSummary" | "custom";
  content: TrajectoryBlock[];
  est_tokens: number;
  marks: ("pruned" | "injected")[];
}

export interface RequestContext {
  item_id: string;
  header_hash?: string;
  turn_index: number;
  matched: boolean;
  recorded_count?: number;
  messages: RequestContextMessage[];
}
