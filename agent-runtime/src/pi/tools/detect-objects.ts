/**
 * `detect_objects`（SDD 26）：按自然语言类别名做开集目标检测。
 *
 * 依赖可选组件 `detect-yoloe`（未安装时本工具不挂载）。取帧复用 `fetchObservation`，
 * 推理在 backend 的常驻 worker 里完成；本工具只搬运字节与结果。
 */
import { langOf, type Bilingual, type ToolZh } from "../../i18n/prompt-lang.js";
import { Type, type ImageContent, type Static, type TextContent } from "@earendil-works/pi-ai";
import type { AgentHarnessTool } from "@earendil-works/pi-agent-core";

import { backendBaseUrl } from "../../atlas/client.js";
import type { ViewerContext } from "../../contracts.js";
import { RuntimeError } from "../../errors.js";
import { fetchObservation } from "../../observation/index.js";

export const DETECT_OBJECTS_TOOL_NAME = "detect_objects";
export const OBJECTS_DETECTED_DETAILS_KIND = "glaux.objects_detected";
export const OVD_PACK_ID = "detect-yoloe";

/** 与 backend `MAX_OVD_CLASSES` 对齐：退火阶段 `set_classes` 随类数线性变慢。 */
const MAX_CLASSES = 10;
const DEFAULT_CONF = 0.15;
const NO_FRAME_SIZE = 640;

/**
 * 工具自带的提示词片段（SDD 15 §7.1、SDD 26 §7.4）：只在 `detect_objects` 已挂载时随插件片段下发。
 * 绝不写进系统提示词 —— 那个位置是跨能力恒真内容，pack 未安装时会把一个不存在的工具讲给模型。
 */
const DETECT_PROMPT: Bilingual = {
  en:
    " When the user asks to locate, find, count or box objects in the current image, call detect_objects " +
    "with the class names instead of eyeballing coordinates yourself. Four rules: (1) class names MUST be " +
    "English noun phrases — Chinese labels match nothing; (2) do NOT add colour, material or size adjectives " +
    "(\"red car\" fails where \"car\" works), pass the plain noun; (3) it is unreliable for object parts " +
    "(wheels, windows, screws) and mostly useless on ultrasound/CT/WSI — say so rather than presenting an " +
    "empty result as proof the object is absent; (4) it returns boxes plus an annotated image.",
  zh:
    "需要定位、查找、计数或框出当前图像里的物体时，调用 detect_objects 并传入类别名，不要自己凭肉眼估坐标。" +
    "四条约束：① 类别名必须用英文名词短语，中文标签匹配不到任何东西；② 不要加颜色、材质、尺寸这类形容词" +
    "（\"red car\" 之类会失效，直接给名词）；③ 它对物体的局部（车轮、车窗、螺丝）不可靠，对超声/CT/WSI " +
    "基本无效，遇到这类图要如实说明，不要把空结果当成「图中没有」；④ 返回框的信息和一张画好框的图。",
};

const DetectObjectsParams = Type.Object({
  classes: Type.Array(Type.String(), {
    description:
      "English noun phrases naming what to look for (1-10 items, plain nouns without adjectives), e.g. [\"car\",\"valve\",\"crack\"].",
    minItems: 1,
    maxItems: MAX_CLASSES,
  }),
  conf: Type.Optional(
    Type.Number({
      description: "Detection confidence threshold, 0.01-0.95. Defaults to 0.15.",
      minimum: 0.01,
      maximum: 0.95,
    }),
  ),
});

export type DetectObjectsParams = Static<typeof DetectObjectsParams>;

export interface ObjectsDetectedDetails {
  kind: typeof OBJECTS_DETECTED_DETAILS_KIND;
  payload: {
    object_id: string;
    pack_id: string;
    classes: string[];
    n_total: number;
    counts_by_label: Record<string, number>;
    truncated: boolean;
  };
}

interface InferResponse {
  ok?: boolean;
  detections: { label: string; score: number; box: number[] }[];
  classes: string[];
  conf: number;
  truncated: boolean;
  image_size: [number, number];
  ms?: { encode: number; set_classes: number; infer: number; post: number };
  preview_png_base64?: string;
  saved_path?: string;
  saved_meta_path?: string;
}

export const detectObjectsPrompt = (options: { lang?: unknown } = {}): string =>
  DETECT_PROMPT[langOf(options as never)];

export function createDetectObjectsTool(
  options: { viewer?: ViewerContext; backendBaseUrl?: string; projectId?: string },
): AgentHarnessTool<undefined, typeof DetectObjectsParams, ObjectsDetectedDetails> {
  const base = (options.backendBaseUrl ?? backendBaseUrl()).replace(/\/+$/u, "");
  const viewer = options.viewer;

  return {
    name: DETECT_OBJECTS_TOOL_NAME,
    label: "Detect objects named in natural language",
    description:
      "Run open-vocabulary object detection on the current image with class names you supply, instead of " +
      "guessing coordinates from the picture. Use it whenever the user wants to locate, find, count or box " +
      "something. Pass ENGLISH noun phrases without adjectives (\"red car\" fails where \"car\" works). " +
      "Unreliable for object parts and on medical imaging (ultrasound/CT/WSI). Returns bounding boxes with " +
      "scores plus an annotated image, and saves both a PNG and a JSON record into the current project.",
    parameters: DetectObjectsParams,
    async execute(_toolCallId, params, signal) {
      const focus = viewer?.focus;
      if (!focus) {
        throw new RuntimeError("no_focus", "No image is open in the viewer.", 409);
      }

      // 类名里的逗号会被 backend 当成分隔符，先就地消解而不是让它悄悄拆成两个类
      const labels = params.classes
        .map((c) => c.replace(/,/gu, " ").trim())
        .filter((c) => c.length > 0);
      if (labels.length === 0) {
        throw new RuntimeError("empty_classes", "classes must contain at least one name.", 400);
      }

      const observation = await fetchObservation(base, focus, {
        size: NO_FRAME_SIZE,
        ...(signal ? { signal } : {}),
      });

      const query = new URLSearchParams();
      query.set("classes", labels.join(","));
      query.set("conf", String(params.conf ?? DEFAULT_CONF));
      if (options.projectId) {
        query.set("project_id", options.projectId);
        query.set("save_name", `detect-${focus.object_id}-${Date.now()}.png`);
      }

      const res = await (globalThis.fetch ?? fetch)(
        `${base}/packs/${OVD_PACK_ID}/infer?${query.toString()}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: observation.bytes,
          ...(signal ? { signal } : {}),
        },
      );
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new RuntimeError(
          "inference_failed",
          `Open-vocabulary detection failed: HTTP ${res.status} ${detail.slice(0, 200)}`,
          502,
        );
      }
      const data = (await res.json()) as InferResponse;

      const counts: Record<string, number> = {};
      for (const d of data.detections) {
        counts[d.label] = (counts[d.label] ?? 0) + 1;
      }

      const details: ObjectsDetectedDetails = {
        kind: OBJECTS_DETECTED_DETAILS_KIND,
        payload: {
          object_id: focus.object_id,
          pack_id: OVD_PACK_ID,
          classes: data.classes,
          n_total: data.detections.length,
          counts_by_label: counts,
          truncated: data.truncated,
        },
      };

      const summary = Object.entries(counts)
        .map(([label, n]) => `${label}: ${n}`)
        .join(", ");
      const head =
        data.detections.length === 0
          ? `Open-vocabulary detection on ${focus.object_id} found nothing matching ` +
            `${data.classes.join(", ")} at confidence >= ${data.conf}. That is not proof the objects are absent — ` +
            `this model is unreliable for object parts and on medical imaging.`
          : `Detected ${data.detections.length} object(s) for ${focus.object_id} ` +
            `(classes: ${data.classes.join(", ")}; confidence >= ${data.conf}): ${summary}. ` +
            `Top score ${data.detections[0]!.score.toFixed(2)}.`;
      const trunc = data.truncated
        ? ` Only the first ${MAX_CLASSES} class names were used.`
        : "";
      const saved = data.saved_path
        ? ` Saved the annotated image to ${data.saved_path}` +
          (data.saved_meta_path ? ` and the record to ${data.saved_meta_path}` : "") +
          " — the user can open them from the file panel."
        : "";

      const content: (TextContent | ImageContent)[] = [
        { type: "text", text: head + trunc + saved },
      ];
      if (data.preview_png_base64) {
        content.push({ type: "image", data: data.preview_png_base64, mimeType: "image/png" });
      }
      return { content, details };
    },
  };
}

export const detectObjectsZh: ToolZh = {
  parameters: {
    classes: "要查找的目标类别名，英文名词短语，1–10 个，不要加颜色/材质/尺寸形容词",
    conf: "置信度阈值，0.01–0.95，默认 0.15",
  },
  description:
    "用自然语言指定目标，在当前图像上做开集目标检测，返回框、分数与一张画好框的图。" +
    "类别名必须是英文名词短语（中文无效）；不要加形容词（\"red car\" 不如 \"car\"）；" +
    "对物体局部（车轮、车窗）和超声/CT/WSI 影像不可靠。需要安装 detect-yoloe 模型组件。",
};
