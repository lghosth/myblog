// 脱敏后的本地实测数据与图表计算 helper（零外部依赖，供交互式演示按需复用）。

export interface ContextPoint {
  step: string;
  label: string;
  /** 单位：万 token */
  tokensWan: number;
  note: string;
  compacted?: boolean;
}

export interface GoalTotalItem {
  id: string;
  label: string;
  duration: string;
  /** 单位：亿 token */
  totalYi: number;
  note: string;
}

export interface DailySessionItem {
  date: string;
  total: number;
  child: number;
}

export interface HarnessStatItem {
  id: "codex" | "antigravity" | "pi" | "opencode" | "deepseek";
  label: string;
  total: number;
  child: number;
  role: string;
}

export interface ProjectHarnessItem {
  label: string;
  counts: Partial<Record<HarnessStatItem["id"], number>>;
}

export interface WorkflowTimelineItem {
  id: string;
  label: string;
  /** 相对 00:41 的分钟偏移 */
  startMin: number;
  endMin: number;
  kind: "review" | "parallel" | "integrate" | "accept";
  detail: string;
}

export const GOAL_CURVES: Record<
  "taskA" | "taskB",
  { title: string; summary: string; points: ContextPoint[] }
> = {
  taskA: {
    title: "任务 A · 12 轮自循环（约 4 小时）",
    summary: "从 32.9 万 token 一路涨到 78.5 万才触发被动压缩，压回 14.6 万。",
    points: [
      {
        step: "节点 1",
        label: "第 1 轮末",
        tokensWan: 32.9,
        note: "刚进入循环，上下文已包含仓库探查与初期日志。",
      },
      {
        step: "节点 2",
        label: "续跑攀升",
        tokensWan: 40.8,
        note: "构建与测试输出持续追加到同一线程。",
      },
      {
        step: "节点 3",
        label: "中段累积",
        tokensWan: 49.5,
        note: "等待测试环境空闲期间插入了辅助核对支线。",
      },
      {
        step: "节点 4",
        label: "高位运行",
        tokensWan: 59.4,
        note: "每次工具调用都顶着近 60 万前缀上下文。",
      },
      { step: "节点 5", label: "逼近上限", tokensWan: 69.8, note: "主动压缩提示未能踩住刹车。" },
      {
        step: "节点 6",
        label: "触发压缩前",
        tokensWan: 78.5,
        note: "抵达上下文上限，即将强制触发被动摘要压缩。",
      },
      {
        step: "压缩后",
        label: "COMPACTED",
        tokensWan: 14.6,
        note: "被动压缩至 14.6 万 token，部分边界细节需重新读文件核对。",
        compacted: true,
      },
    ],
  },
  taskB: {
    title: "任务 B · 5 小时 15 分钟自循环",
    summary: "同样从 25.9 万 token 滚到 78.2 万才触发被动压缩。",
    points: [
      {
        step: "节点 1",
        label: "第 1 轮末",
        tokensWan: 25.9,
        note: "启动后读取冻结方案并开始模块改造。",
      },
      {
        step: "节点 2",
        label: "回归迭代",
        tokensWan: 40.1,
        note: "核心指标已过线，一项辅助校验指标仅差极小一点。",
      },
      {
        step: "节点 3",
        label: "深挖实现",
        tokensWan: 53.0,
        note: "死磕门槛开始尝试替代原型。",
      },
      {
        step: "节点 4",
        label: "继续返工",
        tokensWan: 63.8,
        note: "又尝试带额外校验的实现，上下文继续膨胀。",
      },
      {
        step: "节点 5",
        label: "触发压缩前",
        tokensWan: 78.2,
        note: "上下文触顶后触发被动压缩，最终仍需人工拍板口径。",
      },
    ],
  },
};

export const GOAL_TOTAL_TOKENS: GoalTotalItem[] = [
  {
    id: "run-1",
    label: "长任务 A",
    duration: "约 4–5 小时",
    totalYi: 1.82,
    note: "整场累计扫过的总 token 量（含缓存前缀重复计入）。",
  },
  {
    id: "run-2",
    label: "长任务 B",
    duration: "约 4–5 小时",
    totalYi: 2.3,
    note: "上下文滚到高位后，每轮工具调用都在重复扫底子。",
  },
  {
    id: "run-3",
    label: "长任务 C",
    duration: "约 4–5 小时",
    totalYi: 2.37,
    note: "单场增量计数看似温和，threads 表总扫描量已破两亿。",
  },
  {
    id: "run-4",
    label: "长任务 D",
    duration: "约 5 小时+",
    totalYi: 3.4,
    note: "四场典型四五小时任务里的最高扫描量。",
  },
  {
    id: "run-5",
    label: "58 轮老会话",
    duration: "跨天复用",
    totalYi: 7.0,
    note: "跨天不重开的 58 轮长会话，累计扫描量冲到 7.0 亿。",
  },
];

export const KETTU_DAILY: DailySessionItem[] = [
  { date: "12-04", total: 3, child: 0 },
  { date: "12-05", total: 11, child: 4 },
  { date: "12-06", total: 12, child: 8 },
  { date: "12-07", total: 7, child: 2 },
  { date: "12-08", total: 4, child: 3 },
  { date: "12-09", total: 1, child: 0 },
  { date: "12-10", total: 3, child: 1 },
  { date: "12-11", total: 6, child: 4 },
  { date: "12-12", total: 2, child: 0 },
  { date: "12-13", total: 5, child: 1 },
  { date: "12-14", total: 8, child: 5 },
  { date: "12-15", total: 9, child: 3 },
  { date: "12-16", total: 33, child: 12 },
  { date: "12-17", total: 14, child: 4 },
  { date: "12-18", total: 6, child: 1 },
  { date: "12-19", total: 16, child: 6 },
  { date: "12-20", total: 13, child: 0 },
  { date: "12-21", total: 16, child: 0 },
];

export const KETTU_HARNESS: HarnessStatItem[] = [
  {
    id: "codex",
    label: "Codex",
    total: 90,
    child: 41,
    role: "重型实现、跨文件重构、回归验证与独立审计主力。",
  },
  {
    id: "antigravity",
    label: "Antigravity",
    total: 61,
    child: 10,
    role: "方向梳理、跨模型交叉 Review、阶段汇总与部分巡检。",
  },
  {
    id: "pi",
    label: "Pi",
    total: 12,
    child: 3,
    role: "轻量杂活主力：查远端进程、重启服务、核对进度、分批提交。",
  },
  { id: "opencode", label: "OpenCode", total: 4, child: 0, role: "早期方向头脑风暴与方案对比。" },
  { id: "deepseek", label: "DeepSeek", total: 2, child: 0, role: "轻量工具测试与快速问答。" },
];

export const KETTU_PROJECTS: ProjectHarnessItem[] = [
  { label: "项目 A", counts: { codex: 27, antigravity: 25, pi: 6, opencode: 1 } },
  // 脱敏统计：按项目 A / 项目 B 归并展示，不拆分多余项目。
  { label: "项目 B", counts: { codex: 42, antigravity: 26, pi: 2, opencode: 3 } },
  { label: "个人博客重构", counts: { codex: 11, antigravity: 3 } },
  { label: "临时调试与查询", counts: { codex: 10, antigravity: 7, pi: 4, deepseek: 2 } },
];

export const WORKFLOW_PARALLEL_TIMELINE: WorkflowTimelineItem[] = [
  {
    id: "scope",
    label: "01 确认分工与接口",
    startMin: 0,
    endMin: 1,
    kind: "review",
    detail: "00:41 人工审阅并放行接口边界，避免三路并行合流返工。",
  },
  {
    id: "reader",
    label: "阅读偏好与续读",
    startMin: 1,
    endMin: 14,
    kind: "parallel",
    detail: "00:41–00:55 在独立 worktree 分支完成字号/行距/宽度、专注模式与按篇续读。",
  },
  {
    id: "sharing",
    label: "代码与分享体验",
    startMin: 1,
    endMin: 15,
    kind: "parallel",
    detail: "00:41–00:56 在独立 worktree 分支完成折叠/全屏代码框、锚点与划词分享。",
  },
  {
    id: "content",
    label: "静态导出与阅读工具",
    startMin: 1,
    endMin: 18,
    kind: "parallel",
    detail: "00:41–00:59 在独立 worktree 分支完成 Markdown/代码汇总导出、llms.txt 与 tmux 演示。",
  },
  {
    id: "integrate",
    label: "03 合并集成与双站回归",
    startMin: 18,
    endMin: 27,
    kind: "integrate",
    detail: "00:59–01:08 依次合入三分支并补齐双站 E2E、隐私与无脚本校验。",
  },
  {
    id: "accept",
    label: "04 独立验收交付",
    startMin: 27,
    endMin: 29,
    kind: "accept",
    detail: "01:08–01:10 核对差异与交付物，验收通过。",
  },
];

export const WORKFLOW_TOTAL_MINUTES = 29;

export const GOAL_CURVES_EN: Record<
  "taskA" | "taskB",
  { title: string; summary: string; points: ContextPoint[] }
> = {
  taskA: {
    title: "Task A · 12 self-loop rounds (~4 hours)",
    summary:
      "Context climbed from 329K to 785K tokens before passive compaction cut it back to 146K.",
    points: [
      {
        step: "Pt 1",
        label: "End of Round 1",
        tokensWan: 32.9,
        note: "Initial repo exploration and early logs already fill 329K tokens.",
      },
      {
        step: "Pt 2",
        label: "Climbing",
        tokensWan: 40.8,
        note: "Build and test outputs keep appending to the same thread.",
      },
      {
        step: "Pt 3",
        label: "Mid-run",
        tokensWan: 49.5,
        note: "Side-quest verification scripts added while waiting for the test rig.",
      },
      {
        step: "Pt 4",
        label: "Heavy Floor",
        tokensWan: 59.4,
        note: "Every tool call now carries nearly 600K prefix tokens.",
      },
      {
        step: "Pt 5",
        label: "Near Limit",
        tokensWan: 69.8,
        note: "Prompted proactive compaction failed to stop context growth.",
      },
      {
        step: "Pt 6",
        label: "Pre-compact",
        tokensWan: 78.5,
        note: "Context ceiling hit; forced passive summarization imminent.",
      },
      {
        step: "Compact",
        label: "COMPACTED",
        tokensWan: 14.6,
        note: "Passively compressed to 146K tokens; subtle edge cases had to be re-read from disk.",
        compacted: true,
      },
    ],
  },
  taskB: {
    title: "Task B · 5h 15m self-loop",
    summary: "Context similarly snowballed from 259K to 782K tokens before passive compaction.",
    points: [
      {
        step: "Pt 1",
        label: "End of Round 1",
        tokensWan: 25.9,
        note: "Read frozen spec and started core module refactor.",
      },
      {
        step: "Pt 2",
        label: "Regression",
        tokensWan: 40.1,
        note: "Primary metrics passed; one secondary check missed threshold by a hair.",
      },
      {
        step: "Pt 3",
        label: "Deep Dive",
        tokensWan: 53.0,
        note: "Fixated on threshold and built an alternative prototype.",
      },
      {
        step: "Pt 4",
        label: "Rework",
        tokensWan: 63.8,
        note: "Rewrote again with extra checks as context kept expanding.",
      },
      {
        step: "Pt 5",
        label: "Pre-compact",
        tokensWan: 78.2,
        note: "Hit context ceiling and compacted; still required human judgment on criteria.",
      },
    ],
  },
};

export const GOAL_TOTAL_TOKENS_EN: GoalTotalItem[] = [
  {
    id: "run-1",
    label: "Long Run A",
    duration: "~4–5 hours",
    totalYi: 1.82,
    note: "Cumulative scanned tokens across the entire thread (including cached prefix reads).",
  },
  {
    id: "run-2",
    label: "Long Run B",
    duration: "~4–5 hours",
    totalYi: 2.3,
    note: "At high context floors, every tool call repeatedly scans hundreds of thousands of tokens.",
  },
  {
    id: "run-3",
    label: "Long Run C",
    duration: "~4–5 hours",
    totalYi: 2.37,
    note: "Incremental goal counters looked modest while cumulative thread scans topped 237M.",
  },
  {
    id: "run-4",
    label: "Long Run D",
    duration: "~5+ hours",
    totalYi: 3.4,
    note: "Highest cumulative token scan among the four typical 4–5 hour runs.",
  },
  {
    id: "run-5",
    label: "58-Round Thread",
    duration: "Multi-day",
    totalYi: 7.0,
    note: "A reused 58-round cross-day thread reached 700M cumulative scanned tokens.",
  },
];

export const KETTU_HARNESS_EN: HarnessStatItem[] = [
  {
    id: "codex",
    label: "Codex",
    total: 90,
    child: 41,
    role: "Heavy implementation, cross-file refactors, strict regression suites, and independent audits.",
  },
  {
    id: "antigravity",
    label: "Antigravity",
    total: 61,
    child: 10,
    role: "Upfront scoping, cross-model code reviews, milestone summaries, and scheduled watchdogs.",
  },
  {
    id: "pi",
    label: "Pi",
    total: 12,
    child: 3,
    role: "Fast ops chores: remote process checks, service restarts, status verification, grouped commits.",
  },
  {
    id: "opencode",
    label: "OpenCode",
    total: 4,
    child: 0,
    role: "Early architectural brainstorming and option comparisons.",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    total: 2,
    child: 0,
    role: "Lightweight tool testing and quick Q&A.",
  },
];

export const KETTU_PROJECTS_EN: ProjectHarnessItem[] = [
  { label: "Project A", counts: { codex: 27, antigravity: 25, pi: 6, opencode: 1 } },
  { label: "Project B", counts: { codex: 42, antigravity: 26, pi: 2, opencode: 3 } },
  { label: "Blog Refactor", counts: { codex: 11, antigravity: 3 } },
  { label: "Scratch & Debugging", counts: { codex: 10, antigravity: 7, pi: 4, deepseek: 2 } },
];

export const WORKFLOW_PARALLEL_TIMELINE_EN: WorkflowTimelineItem[] = [
  {
    id: "scope",
    label: "01 Lock Ownership & Interfaces",
    startMin: 0,
    endMin: 1,
    kind: "review",
    detail:
      "00:41 Human review gate locking interface contracts to prevent parallel merge conflicts.",
  },
  {
    id: "reader",
    label: "Reading Prefs & Resume",
    startMin: 1,
    endMin: 14,
    kind: "parallel",
    detail:
      "00:41–00:55 Built typography controls, focus mode, and per-post resume in an isolated worktree.",
  },
  {
    id: "sharing",
    label: "Code & Selection Sharing",
    startMin: 1,
    endMin: 15,
    kind: "parallel",
    detail:
      "00:41–00:56 Built collapsible/fullscreen code blocks, heading anchors, and selection sharing in an isolated worktree.",
  },
  {
    id: "content",
    label: "Static Exports & Reading Tools",
    startMin: 1,
    endMin: 18,
    kind: "parallel",
    detail:
      "00:41–00:59 Built Markdown/code exports, llms.txt, and interactive tmux demo in an isolated worktree.",
  },
  {
    id: "integrate",
    label: "03 Merge & Dual-Site Checks",
    startMin: 18,
    endMin: 27,
    kind: "integrate",
    detail:
      "00:59–01:08 Merged all three branches and ran dual-site E2E, privacy, and no-JS checks.",
  },
  {
    id: "accept",
    label: "04 Independent Acceptance",
    startMin: 27,
    endMin: 29,
    kind: "accept",
    detail: "01:08–01:10 Audited diffs and deliverables; accepted.",
  },
];

export function scaleLinear(
  value: number,
  domainMax: number,
  rangeStart: number,
  rangeEnd: number,
): number {
  if (domainMax <= 0) return rangeStart;
  const ratio = Math.min(1, Math.max(0, value / domainMax));
  return rangeStart + ratio * (rangeEnd - rangeStart);
}

export function polylinePoints(coords: readonly { x: number; y: number }[]): string {
  return coords.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
}

export function summarizeDaily(items: readonly DailySessionItem[]) {
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const child = items.reduce((sum, item) => sum + item.child, 0);
  const peak = items.reduce<DailySessionItem | undefined>(
    (best, item) => (!best || item.total > best.total ? item : best),
    undefined,
  );
  return { total, child, peak, days: items.length };
}

export function summarizeHarness(item: HarnessStatItem, grandTotal: number) {
  const standalone = Math.max(0, item.total - item.child);
  const sharePct = grandTotal > 0 ? Math.round((item.total / grandTotal) * 1000) / 10 : 0;
  const childPct = item.total > 0 ? Math.round((item.child / item.total) * 100) : 0;
  return { standalone, sharePct, childPct };
}

export function projectTotal(item: ProjectHarnessItem): number {
  return Object.values(item.counts).reduce<number>((sum, n) => sum + (n ?? 0), 0);
}

export function timelinePercent(item: WorkflowTimelineItem, totalMinutes = WORKFLOW_TOTAL_MINUTES) {
  if (totalMinutes <= 0) return { left: 0, width: 0 };
  const left = (Math.max(0, item.startMin) / totalMinutes) * 100;
  const rawWidth = (Math.max(0, item.endMin - item.startMin) / totalMinutes) * 100;
  return { left, width: Math.max(3, rawWidth) };
}
