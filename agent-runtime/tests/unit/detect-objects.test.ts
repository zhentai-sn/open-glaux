/** SDD 26：开集检测工具的参数约束与提示词分层。 */
import { describe, expect, it } from "vitest";

import {
  createDetectObjectsTool,
  DETECT_OBJECTS_TOOL_NAME,
  detectObjectsPrompt,
  OVD_PACK_ID,
} from "../../src/pi/tools/detect-objects.js";

describe("detect_objects prompt fragment", () => {
  it("stays on the tool instead of the system prompt", () => {
    const en = detectObjectsPrompt({ lang: "en" });
    expect(en).toContain("detect_objects");
    // 四条约束必须都在，缺一条模型就会用中文或加形容词（SDD 26 D-05）
    expect(en).toContain("English noun phrases");
    expect(en.toLowerCase()).toContain("adjectives");
    expect(en).toContain("object parts");
    expect(en).toContain("ultrasound");
  });

  it("carries the same four constraints in Chinese", () => {
    const zh = detectObjectsPrompt({ lang: "zh" });
    expect(zh).toContain("detect_objects");
    expect(zh).toContain("英文名词短语");
    expect(zh).toContain("形容词");
    expect(zh).toContain("不可靠");
  });

  it("defaults to English when no language is given", () => {
    expect(detectObjectsPrompt()).toBe(detectObjectsPrompt({ lang: "en" }));
  });
});

describe("detect_objects tool shape", () => {
  it("declares the pack it depends on", () => {
    const tool = createDetectObjectsTool({ backendBaseUrl: "http://127.0.0.1:8000" });
    expect(tool.name).toBe(DETECT_OBJECTS_TOOL_NAME);
    expect(OVD_PACK_ID).toBe("detect-yoloe");
  });

  it("refuses to run without a focus image", async () => {
    const tool = createDetectObjectsTool({ backendBaseUrl: "http://127.0.0.1:8000" });
    await expect(
      tool.execute("call-1", { classes: ["car"] }, undefined as never, undefined as never, undefined as never),
    ).rejects.toThrow(/No image is open/u);
  });
});
