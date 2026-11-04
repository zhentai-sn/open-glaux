/** SDD 25 §7.8：needs_pack 挂载判定与工具目录透出。 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

import { toolCatalog, unavailableReason } from "../../src/plugins/registry.js";
import type { GlauxPlugin, PluginTool } from "../../src/plugins/types.js";
import type { HarnessToolContext } from "../../src/pi/harness-registry.js";
import { readyPacks, resetPackCache } from "../../src/packs/client.js";

const ctx = (readyPacks?: ReadonlySet<string>): HarnessToolContext =>
  ({
    connection: { provider: "test", model: "test", vision: true },
    ...(readyPacks ? { readyPacks } : {}),
  }) as unknown as HarnessToolContext;

const packTool = (pack: string): PluginTool => ({
  name: "demo_pack_tool",
  effect: "compute",
  requires: { vision: true, pack },
  supports: () => true,
  create: () => { throw new Error("not created"); },
  promptFragment: () => "",
});

const plugin: GlauxPlugin = {
  name: "demo",
  applies: () => true,
  tools: [packTool("depth-dav2s")],
};

describe("needs_pack gating", () => {
  it("reports needs_pack when the pack is not ready", () => {
    const reason = unavailableReason(plugin, plugin.tools![0]!, ctx(new Set<string>(["other-pack"])));
    expect(reason).toBe("needs_pack");
  });

  it("has no reason when the pack is ready", () => {
    const reason = unavailableReason(plugin, plugin.tools![0]!, ctx(new Set(["depth-dav2s"])));
    expect(reason).toBeUndefined();
  });

  it("treats a missing readyPacks set as not ready", () => {
    expect(unavailableReason(plugin, plugin.tools![0]!, ctx())).toBe("needs_pack");
  });

  it("exposes the pack id in the tool catalogue", () => {
    const item = toolCatalog([plugin]).find((entry) => entry.name === "demo_pack_tool");
    expect(item?.pack).toBe("depth-dav2s");
    expect(item?.requires).toContain("pack");
  });

  it("omits pack for tools that do not declare it", () => {
    const plain: GlauxPlugin = {
      name: "plain",
      applies: () => true,
      tools: [{
        name: "plain_tool", effect: "read", requires: {}, supports: () => true,
        create: () => { throw new Error("not created"); }, promptFragment: () => "",
      }],
    };
    const item = toolCatalog([plain]).find((entry) => entry.name === "plain_tool");
    expect(item?.pack).toBeUndefined();
  });
});

describe("readyPacks client", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => { resetPackCache(); });
  afterEach(() => { globalThis.fetch = originalFetch; resetPackCache(); });

  it("collects ids whose status is ready", async () => {
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({
      packs: [
        { id: "vision-runtime", status: "ready" },
        { id: "depth-dav2s", status: "absent" },
      ],
    }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;

    const ids = await readyPacks(0);
    expect([...ids]).toEqual(["vision-runtime"]);
  });

  it("degrades to an empty set when the backend fails", async () => {
    globalThis.fetch = vi.fn(async () => { throw new Error("boom"); }) as unknown as typeof fetch;
    const ids = await readyPacks(0);
    expect(ids.size).toBe(0);
  });

  it("caches within the TTL window", async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ packs: [{ id: "a", status: "ready" }] }),
      { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
    globalThis.fetch = spy;
    await readyPacks(1_000);
    await readyPacks(2_000);
    expect(spy).toHaveBeenCalledTimes(1);
    await readyPacks(1_000 + 10_000);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe("工具提示词归属（SDD 15 §7.1）", () => {
  it("estimate_depth 的指引在工具自带的 promptFragment，不在系统提示词", async () => {
    const { PLUGINS, pluginTools, promptFragmentParts } = await import("../../src/plugins/registry.js");
    const tool = pluginTools(PLUGINS).find((t) => t.name === "estimate_depth");
    expect(tool).toBeTruthy();
    const ctx = { lang: "en" } as unknown as HarnessToolContext;
    // 工具片段本身带指引
    expect(tool!.promptFragment(ctx)).toContain("estimate_depth");
    // 未挂载（mounted 为空）时不下发任何片段
    expect(promptFragmentParts(ctx, new Set<string>(), PLUGINS).map((p) => p.text).join("")).not.toContain("estimate_depth");
    // 已挂载时才出现
    expect(promptFragmentParts(ctx, new Set(["estimate_depth"]), PLUGINS).map((p) => p.text).join("")).toContain("estimate_depth");
  });

  it("detect_objects 的指引在工具自带的 promptFragment，不在系统提示词", async () => {
    const { PLUGINS, pluginTools, promptFragmentParts } = await import("../../src/plugins/registry.js");
    const { SYSTEM_PROMPT } = await import("../../src/pi/harness-registry.js");
    const tool = pluginTools(PLUGINS).find((t) => t.name === "detect_objects");
    expect(tool).toBeTruthy();
    // SDD 26 §7.4：必须在挂载条件里声明包，未装时整段指引随工具一起消失
    expect(tool!.requires.pack).toBe("detect-yoloe");

    const ctx = { lang: "en" } as unknown as HarnessToolContext;
    expect(tool!.promptFragment(ctx)).toContain("detect_objects");
    expect(promptFragmentParts(ctx, new Set<string>(), PLUGINS).map((p) => p.text).join("")).not.toContain("detect_objects");
    expect(promptFragmentParts(ctx, new Set(["detect_objects"]), PLUGINS).map((p) => p.text).join("")).toContain("detect_objects");

    // 系统提示词是跨能力恒真内容，不得出现任何单个工具名（SDD 26 §15.4 第 16 条）
    expect(SYSTEM_PROMPT.en).not.toContain("detect_objects");
    expect(SYSTEM_PROMPT.zh).not.toContain("detect_objects");
  });
});
