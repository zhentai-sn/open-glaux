# Glaux SVG 复用模板

所有模板均遵循 `SKILL.md` 的暖白 `#FCFCFB` + 暖黑 `#141413` + 品牌紫 `#7C4DD6` / `#B58BF2` 体系，零外部依赖，可直接拼接使用。

---

## 1. 公共骨架与统一页眉（1280×720）

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <title>Glaux · 图表标题</title>
  <defs>
    <clipPath id="clip-split-pill">
      <rect x="976" y="28" width="272" height="40" rx="10"/>
    </clipPath>
    <marker id="arrow-dark" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#141413"/>
    </marker>
    <marker id="arrow-purple" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#7C4DD6"/>
    </marker>
    <marker id="arrow-muted" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#8C867A"/>
    </marker>
    <style>
      text { font-family: "Inter", "Noto Sans SC", "Source Han Sans SC", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
      .mono { font-family: "JetBrains Mono", "Cascadia Code", Menlo, Consolas, monospace; }
      .brand-word { fill: #FAF9F5; font-size: 25px; font-weight: 700; letter-spacing: 4.6px; }
      .main-title { fill: #141413; font-size: 34px; font-weight: 800; letter-spacing: -0.5px; }
      .pill-text { font-size: 16px; font-weight: 700; }
      .header-sub { fill: #5C584F; font-size: 16px; font-weight: 600; }
    </style>
  </defs>

  <rect width="1280" height="720" fill="#FCFCFB"/>

  <!-- 左上品牌块（小鸮实际墨迹 x=2..14, y=4..15，3x 下为 36x33px；细隔线 + 宽字距 GLAUX，居中 A 亮紫高亮） -->
  <rect x="32" y="26" width="232" height="78" rx="12" fill="#141413"/>
  <g transform="translate(48, 36) scale(3)" shape-rendering="crispEdges">
    <path fill="#B58BF2" d="M5 4h2v1h-2z M9 4h2v1h-2z M4 5h3v1h-3z M9 5h3v1h-3z M3 6h10v1h-10z M2 7h2v1h-2z M6 7h4v1h-4z M12 7h2v1h-2z M2 8h1v1h-1z M7 8h2v1h-2z M13 8h1v1h-1z M2 9h1v1h-1z M7 9h2v1h-2z M13 9h1v1h-1z M2 10h2v1h-2z M6 10h4v1h-4z M12 10h2v1h-2z M2 11h12v1h-12z M3 12h10v1h-10z M4 13h8v1h-8z M6 14h4v1h-4z"/>
  </g>
  <line x1="106" y1="48" x2="106" y2="82" stroke="#34322E" stroke-width="1.2"/>
  <text x="122" y="74" class="brand-word">GL<tspan fill="#B58BF2">A</tspan>UX</text>
  <text x="292" y="77" class="main-title">图表主标题</text>

  <!-- 右上双色分体胶囊 -->
  <g clip-path="url(#clip-split-pill)">
    <rect x="976" y="28" width="126" height="40" fill="#141413"/>
    <rect x="1102" y="28" width="146" height="40" fill="#7C4DD6"/>
  </g>
  <text x="1039" y="54" text-anchor="middle" class="pill-text" fill="#FAF9F5">open-glaux</text>
  <text x="1175" y="54" text-anchor="middle" class="pill-text" fill="#FFFFFF">Harness v0.5</text>
  <text x="1248" y="96" text-anchor="end" class="header-sub">图表类型 · 副标题</text>

  <!-- 顶栏 2px 贯通线 -->
  <line x1="32" y1="126" x2="1248" y2="126" stroke="#141413" stroke-width="2"/>
</svg>
```

---

## 2. 分层架构图模块（L3 / L2 / L1）

```xml
<!-- 普通层（浅暖灰 #F3F2EE，品牌紫徽章） -->
<g>
  <rect x="32" y="156" width="1216" height="128" rx="14" fill="#F3F2EE"/>
  <rect x="66" y="198" width="68" height="44" rx="10" fill="#7C4DD6"/>
  <text x="100" y="227" text-anchor="middle" fill="#FFFFFF" font-size="20" font-weight="800">L3</text>
  <text x="172" y="229" fill="#141413" font-size="24" font-weight="800">交互层</text>
  <text x="468" y="228" text-anchor="middle" fill="#141413" font-size="23" font-weight="700">能力项 1</text>
  <text x="768" y="228" text-anchor="middle" fill="#141413" font-size="23" font-weight="700">能力项 2</text>
  <text x="1068" y="228" text-anchor="middle" fill="#141413" font-size="23" font-weight="700">能力项 3</text>
</g>

<!-- 核心高亮层（暖黑 #141413，亮紫 #B58BF2 徽章与核心项） -->
<g>
  <rect x="32" y="352" width="1216" height="128" rx="14" fill="#141413"/>
  <rect x="66" y="394" width="68" height="44" rx="10" fill="#B58BF2"/>
  <text x="100" y="423" text-anchor="middle" fill="#141413" font-size="20" font-weight="800">L2</text>
  <text x="172" y="425" fill="#FAF9F5" font-size="24" font-weight="800">智能体层</text>
  <text x="468" y="424" text-anchor="middle" fill="#B58BF2" font-size="23" font-weight="700">核心能力 1</text>
  <text x="768" y="424" text-anchor="middle" fill="#B58BF2" font-size="23" font-weight="700">核心能力 2</text>
  <text x="1068" y="424" text-anchor="middle" fill="#B58BF2" font-size="23" font-weight="700">核心能力 3</text>
</g>
```

---

## 3. 流程图节点与正交连线组件

```xml
<!-- 普通步骤卡（带紫色序号标） -->
<g transform="translate(32, 180)">
  <rect width="248" height="104" rx="12" fill="#F3F2EE"/>
  <rect x="18" y="18" width="38" height="24" rx="6" fill="#7C4DD6"/>
  <text x="37" y="35" text-anchor="middle" class="mono" fill="#FFFFFF" font-size="13" font-weight="700">01</text>
  <text x="68" y="36" fill="#141413" font-size="18" font-weight="700">组装上下文</text>
  <text x="18" y="68" fill="#5C584F" font-size="13.5">指令 · Skills · 工具目录</text>
  <text x="18" y="88" fill="#8C867A" font-size="12" class="mono">before_turn</text>
</g>

<!-- 核心决策 / 智能体节点（暖黑底 + 亮紫关键词） -->
<g transform="translate(352, 180)">
  <rect width="268" height="104" rx="12" fill="#141413"/>
  <rect x="18" y="18" width="38" height="24" rx="6" fill="#B58BF2"/>
  <text x="37" y="35" text-anchor="middle" class="mono" fill="#141413" font-size="13" font-weight="800">02</text>
  <text x="68" y="36" fill="#FAF9F5" font-size="18" font-weight="700">调用多模态模型</text>
  <text x="18" y="68" fill="#B58BF2" font-size="14" font-weight="700">推理规划 / 生成工具调用</text>
  <text x="18" y="88" fill="#D8D4C8" font-size="12" class="mono">Pi Agent Core</text>
</g>

<!-- 条件分支节点（紫色粗描边圆角胶囊） -->
<g transform="translate(692, 194)">
  <rect width="212" height="76" rx="38" fill="#FCFCFB" stroke="#7C4DD6" stroke-width="2.2"/>
  <text x="106" y="37" text-anchor="middle" fill="#141413" font-size="17" font-weight="800">包含工具调用？</text>
  <text x="106" y="58" text-anchor="middle" fill="#7C4DD6" font-size="13" font-weight="600">有 → 执行 · 无 → 结束</text>
</g>

<!-- 人工复核 / 守卫节点（虚线框 + 语义徽标） -->
<g transform="translate(976, 180)">
  <rect width="272" height="104" rx="12" fill="#FCFCFB" stroke="#7C4DD6" stroke-width="1.6" stroke-dasharray="6 4"/>
  <rect x="194" y="16" width="62" height="22" rx="5" fill="#EDF7F2" stroke="#9BD3B7" stroke-width="1"/>
  <text x="225" y="31" text-anchor="middle" class="mono" fill="#1E8C55" font-size="11" font-weight="700">GUARD</text>
  <text x="18" y="36" fill="#141413" font-size="18" font-weight="700">权限与人工复核</text>
  <text x="18" y="68" fill="#5C584F" font-size="13.5">越界拦截 · 审批挂起 · 预算</text>
  <text x="18" y="88" fill="#8C867A" font-size="12" class="mono">tool_call · ask_user</text>
</g>

<!-- 正交圆角回路连线 + 防压字标签胶囊 -->
<path d="M 798 270 V 352 Q 798 360 790 360 H 494 Q 486 360 486 352 V 288"
      fill="none" stroke="#7C4DD6" stroke-width="2" marker-end="url(#arrow-purple)"/>
<rect x="598" y="347" width="88" height="26" rx="6" fill="#FCFCFB" stroke="#C8B1F0" stroke-width="1.2"/>
<text x="642" y="364.5" text-anchor="middle" fill="#5E36A8" font-size="13" font-weight="700">下一轮迭代</text>
```

---

## 4. 统计图表与 KPI 摘要卡组件

```xml
<!-- 顶部 KPI 摘要条（主指标深黑 + 亮紫读数，次指标浅暖灰） -->
<g transform="translate(32, 152)">
  <!-- 主 KPI 卡 -->
  <rect x="0" y="0" width="286" height="96" rx="12" fill="#141413"/>
  <text x="22" y="30" fill="#D8D4C8" font-size="13" font-weight="600">HC 分割 Dice（示例）</text>
  <text x="22" y="74" class="mono" fill="#B58BF2" font-size="34" font-weight="800">0.982</text>
  <text x="148" y="72" class="mono" fill="#4EC98A" font-size="14" font-weight="700">+0.024</text>

  <!-- 次 KPI 卡 -->
  <rect x="308" y="0" width="286" height="96" rx="12" fill="#F3F2EE"/>
  <text x="330" y="30" fill="#5C584F" font-size="13" font-weight="600">平均绝对误差 MAE（示例）</text>
  <text x="330" y="74" class="mono" fill="#141413" font-size="34" font-weight="800">1.13</text>
  <text x="424" y="72" class="mono" fill="#5C584F" font-size="16" font-weight="700">mm</text>
</g>

<!-- 极简分组柱状图区（去垂直网格、柱顶直标） -->
<g transform="translate(32, 286)">
  <!-- 仅保留淡暖灰水平参考线 -->
  <line x1="72" y1="40" x2="1180" y2="40" stroke="#E8E6DC" stroke-width="1" stroke-dasharray="4 4"/>
  <line x1="72" y1="140" x2="1180" y2="140" stroke="#E8E6DC" stroke-width="1" stroke-dasharray="4 4"/>
  <line x1="72" y1="240" x2="1180" y2="240" stroke="#E8E6DC" stroke-width="1" stroke-dasharray="4 4"/>
  <!-- X 轴深黑基线 -->
  <line x1="72" y1="340" x2="1180" y2="340" stroke="#141413" stroke-width="1.8"/>

  <!-- Y 轴等宽刻度 -->
  <text x="58" y="45" text-anchor="end" class="mono" fill="#8C867A" font-size="13">100%</text>
  <text x="58" y="145" text-anchor="end" class="mono" fill="#8C867A" font-size="13">66%</text>
  <text x="58" y="245" text-anchor="end" class="mono" fill="#8C867A" font-size="13">33%</text>
  <text x="58" y="344" text-anchor="end" class="mono" fill="#8C867A" font-size="13">0%</text>

  <!-- 分组柱（基线暖黑/暖灰 + Glaux 品牌紫主角） -->
  <g transform="translate(150, 0)">
    <!-- Baseline 柱 -->
    <rect x="0" y="156" width="54" height="184" rx="6" fill="#D5D2C8"/>
    <text x="27" y="144" text-anchor="middle" class="mono" fill="#5C584F" font-size="14" font-weight="700">61.2%</text>
    <!-- Glaux 主角柱 -->
    <rect x="66" y="72" width="54" height="268" rx="6" fill="#7C4DD6"/>
    <text x="93" y="60" text-anchor="middle" class="mono" fill="#7C4DD6" font-size="15" font-weight="800">89.4%</text>
    <text x="60" y="368" text-anchor="middle" fill="#141413" font-size="15" font-weight="700">任务组 A</text>
  </g>
</g>
```
