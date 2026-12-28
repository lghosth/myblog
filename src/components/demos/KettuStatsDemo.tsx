import { createMemo, createSignal, For, Match, Show, Switch } from "solid-js";
import { render } from "solid-js/web";
import {
  KETTU_DAILY,
  KETTU_HARNESS,
  KETTU_HARNESS_EN,
  KETTU_PROJECTS,
  KETTU_PROJECTS_EN,
  WORKFLOW_PARALLEL_TIMELINE,
  WORKFLOW_PARALLEL_TIMELINE_EN,
  WORKFLOW_TOTAL_MINUTES,
  projectTotal,
  scaleLinear,
  summarizeDaily,
  summarizeHarness,
  timelinePercent,
  type HarnessStatItem,
} from "@/toolkit/demos/workflowCharts";
import "./workflow-charts.css";

type Tab = "daily" | "harness" | "projects" | "timeline";
type DailyMode = "stacked" | "total" | "child";

const HARNESS_COLOR: Record<HarnessStatItem["id"], string> = {
  codex: "var(--wf-codex)",
  antigravity: "var(--wf-antigravity)",
  pi: "var(--wf-pi)",
  opencode: "var(--wf-opencode)",
  deepseek: "var(--wf-deepseek)",
};

const HARNESS_ORDER: HarnessStatItem["id"][] = [
  "codex",
  "antigravity",
  "pi",
  "opencode",
  "deepseek",
];

const KIND_COLOR = {
  review: "var(--wf-warn)",
  parallel: "var(--wf-codex)",
  integrate: "var(--wf-antigravity)",
  accept: "var(--wf-pi)",
};

const SVG_W = 580;
const SVG_H = 220;
const PAD = { top: 20, right: 16, bottom: 38, left: 36 };
const PLOT_W = SVG_W - PAD.left - PAD.right;
const PLOT_H = SVG_H - PAD.top - PAD.bottom;

export default function KettuStatsDemo(props: { isEn?: boolean }) {
  const isEn = () => Boolean(props.isEn);
  const harnessList = () => (isEn() ? KETTU_HARNESS_EN : KETTU_HARNESS);
  const projectList = () => (isEn() ? KETTU_PROJECTS_EN : KETTU_PROJECTS);
  const timelineList = () => (isEn() ? WORKFLOW_PARALLEL_TIMELINE_EN : WORKFLOW_PARALLEL_TIMELINE);

  const [tab, setTab] = createSignal<Tab>("daily");
  const [dailyMode, setDailyMode] = createSignal<DailyMode>("stacked");
  const [selectedDayIdx, setSelectedDayIdx] = createSignal(12); // 12-16 峰值日
  const [selectedHarnessIdx, setSelectedHarnessIdx] = createSignal(0);
  const [selectedProjectIdx, setSelectedProjectIdx] = createSignal(0);
  const [selectedStepIdx, setSelectedStepIdx] = createSignal(1);

  const dailySummary = summarizeDaily(KETTU_DAILY);
  const maxDaily = createMemo(() =>
    dailyMode() === "child"
      ? Math.max(...KETTU_DAILY.map((d) => d.child))
      : Math.max(...KETTU_DAILY.map((d) => d.total)),
  );
  const selectedDay = createMemo(() => KETTU_DAILY[selectedDayIdx()] ?? KETTU_DAILY[0]);
  const selectedHarness = createMemo(() => harnessList()[selectedHarnessIdx()] ?? harnessList()[0]);
  const selectedHarnessStats = createMemo(() =>
    summarizeHarness(selectedHarness(), dailySummary.total),
  );
  const selectedProject = createMemo(() => projectList()[selectedProjectIdx()] ?? projectList()[0]);
  const selectedStep = createMemo(() => timelineList()[selectedStepIdx()] ?? timelineList()[0]);
  const maxProjectTotal = Math.max(...KETTU_PROJECTS.map(projectTotal));

  return (
    <div class="wf-chart-box">
      <p class="wf-chart-intro">
        {isEn()
          ? `Aggregated from sanitized local Kettu sessions (2026-12-04 to 12-21): ${dailySummary.total} total sessions, including ${dailySummary.child} spawned child sessions.`
          : `统计自 2026-12-04 ～ 12-21 本地 Kettu 会话（已脱敏）：共 ${dailySummary.total} 个会话、${dailySummary.child} 个派生子会话。`}
      </p>

      <div
        class="wf-chart-tabs"
        role="group"
        aria-label={isEn() ? "Select metric view" : "选择统计维度"}
      >
        <button type="button" aria-pressed={tab() === "daily"} onClick={() => setTab("daily")}>
          {isEn() ? "Daily Trend (18d)" : "按日趋势 (18天)"}
        </button>
        <button type="button" aria-pressed={tab() === "harness"} onClick={() => setTab("harness")}>
          {isEn() ? "Harness Mix" : "Harness 构成"}
        </button>
        <button
          type="button"
          aria-pressed={tab() === "projects"}
          onClick={() => setTab("projects")}
        >
          {isEn() ? "By Project" : "任务类型分布"}
        </button>
        <button
          type="button"
          aria-pressed={tab() === "timeline"}
          onClick={() => setTab("timeline")}
        >
          {isEn() ? "3-Way Timeline" : "三路并行时间线"}
        </button>
      </div>

      <Switch>
        <Match when={tab() === "daily"}>
          <div>
            <div
              class="wf-chart-filters"
              role="group"
              aria-label={isEn() ? "Daily display mode" : "按日显示方式"}
            >
              <button
                type="button"
                aria-pressed={dailyMode() === "stacked"}
                onClick={() => setDailyMode("stacked")}
              >
                {isEn() ? "Stacked (Parent + Child)" : "堆叠（主 + 子）"}
              </button>
              <button
                type="button"
                aria-pressed={dailyMode() === "total"}
                onClick={() => setDailyMode("total")}
              >
                {isEn() ? "Total Only" : "仅看总数"}
              </button>
              <button
                type="button"
                aria-pressed={dailyMode() === "child"}
                onClick={() => setDailyMode("child")}
              >
                {isEn() ? "Child Sessions Only" : "仅看派生子会话"}
              </button>
            </div>

            <svg
              class="wf-chart-svg"
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              role="img"
              aria-label={
                isEn() ? "18-day Kettu daily session counts" : "18 天 Kettu 每日会话数量柱状图"
              }
            >
              <For each={[0, 10, 20, 30]}>
                {(tick) => {
                  const show = () => tick <= maxDaily() + 4;
                  const y = () => scaleLinear(tick, maxDaily() || 1, PAD.top + PLOT_H, PAD.top);
                  return (
                    <Show when={show()}>
                      <line
                        class="wf-chart-gridline"
                        x1={PAD.left}
                        y1={y()}
                        x2={SVG_W - PAD.right}
                        y2={y()}
                      />
                      <text
                        class="wf-chart-axis-text"
                        x={PAD.left - 6}
                        y={y() + 4}
                        text-anchor="end"
                      >
                        {tick}
                      </text>
                    </Show>
                  );
                }}
              </For>
              <For each={KETTU_DAILY}>
                {(day, index) => {
                  const slotW = PLOT_W / KETTU_DAILY.length;
                  const barW = Math.max(10, slotW * 0.68);
                  const x = PAD.left + index() * slotW + (slotW - barW) / 2;
                  const baseY = PAD.top + PLOT_H;
                  const totalH = () =>
                    scaleLinear(
                      dailyMode() === "child" ? day.child : day.total,
                      maxDaily() || 1,
                      0,
                      PLOT_H,
                    );
                  const childH = () => scaleLinear(day.child, maxDaily() || 1, 0, PLOT_H);
                  const isSelected = () => selectedDayIdx() === index();
                  return (
                    <g style={{ cursor: "pointer" }} onClick={() => setSelectedDayIdx(index())}>
                      <rect
                        x={x - 1}
                        y={PAD.top}
                        width={barW + 2}
                        height={PLOT_H}
                        class={isSelected() ? "wf-chart-bar-hit-active" : "wf-chart-bar-hit"}
                        rx="3"
                      />
                      <Show when={dailyMode() !== "child"}>
                        <rect
                          x={x}
                          y={baseY - totalH()}
                          width={barW}
                          height={totalH()}
                          class="wf-chart-bar-total"
                          rx="2"
                        />
                      </Show>
                      <Show when={dailyMode() !== "total" && day.child > 0}>
                        <rect
                          x={x}
                          y={baseY - childH()}
                          width={barW}
                          height={childH()}
                          class="wf-chart-bar-child"
                          rx="2"
                        />
                      </Show>
                      <Show when={index() % 3 === 0 || isSelected()}>
                        <text
                          class="wf-chart-axis-text"
                          x={x + barW / 2}
                          y={SVG_H - 14}
                          text-anchor="middle"
                        >
                          {day.date}
                        </text>
                      </Show>
                    </g>
                  );
                }}
              </For>
            </svg>

            <div class="wf-chart-legend">
              <span>
                <i class="wf-chart-dot" style={{ background: "var(--wf-codex)" }} />
                {isEn() ? "Standalone / Workflow Steps" : "独立会话 / 工作流步骤"}
              </span>
              <span>
                <i class="wf-chart-dot" style={{ background: "var(--wf-antigravity)" }} />
                {isEn() ? "Parent-Spawned Child Sessions" : "父会话派生的子会话"}
              </span>
            </div>

            <div class="wf-chart-detail" aria-live="polite">
              <strong>
                {isEn()
                  ? `${selectedDay().date}: ${selectedDay().total} total sessions (${selectedDay().child} child sessions)`
                  : `${selectedDay().date}：共 ${selectedDay().total} 个会话（其中派生子会话 ${selectedDay().child} 个）`}
              </strong>
              <span>
                {selectedDay().date === "12-16"
                  ? isEn()
                    ? "Peak day: parallel implementation bursts and independent audits running concurrently."
                    : "单日峰值日：多轮任务并行与独立审计集中推进。"
                  : selectedDay().date === "12-20" || selectedDay().date === "12-21"
                    ? isEn()
                      ? "Blog sprint YAML workflow steps were dispatched directly by the engine and are not counted as parent-child spawns."
                      : "这两天博客收工的 YAML 工作流步骤由引擎直调，不计入父子会话树的 child 计数。"
                    : isEn()
                      ? "Click any bar to inspect that day's breakdown."
                      : "点击任意柱子可切换查看当日明细。"}
              </span>
            </div>
          </div>
        </Match>

        <Match when={tab() === "harness"}>
          <div>
            <div
              class="wf-chart-bars"
              role="group"
              aria-label={isEn() ? "Harness session breakdown" : "Harness 会话构成"}
            >
              <For each={harnessList()}>
                {(item, index) => {
                  const stats = summarizeHarness(item, dailySummary.total);
                  return (
                    <button
                      type="button"
                      class="wf-chart-bar-row"
                      aria-pressed={selectedHarnessIdx() === index()}
                      onClick={() => setSelectedHarnessIdx(index())}
                    >
                      <span>{item.label}</span>
                      <span class="wf-chart-track" aria-hidden="true">
                        <span
                          class="wf-chart-fill"
                          style={{
                            width: `${(stats.standalone / 90) * 100}%`,
                            background: HARNESS_COLOR[item.id],
                          }}
                        />
                        <Show when={item.child > 0}>
                          <span
                            class="wf-chart-fill"
                            style={{
                              width: `${(item.child / 90) * 100}%`,
                              background: HARNESS_COLOR[item.id],
                              opacity: 0.52,
                            }}
                          />
                        </Show>
                      </span>
                      <strong>{item.total}</strong>
                    </button>
                  );
                }}
              </For>
            </div>
            <div class="wf-chart-legend">
              <span>
                {isEn() ? "Solid: Standalone / Workflow Steps" : "深色：独立主会话 / 工作流步骤"}
              </span>
              <span>{isEn() ? "Light: Parent-Spawned Children" : "浅色：父会话派生子会话"}</span>
            </div>
            <div class="wf-chart-detail" aria-live="polite">
              <strong>
                {isEn()
                  ? `${selectedHarness().label}: ${selectedHarness().total} (${selectedHarnessStats().sharePct}%), including ${selectedHarness().child} child sessions (${selectedHarnessStats().childPct}%)`
                  : `${selectedHarness().label}：${selectedHarness().total} 个（占 ${selectedHarnessStats().sharePct}%），其中子会话 ${selectedHarness().child} 个（${selectedHarnessStats().childPct}%）`}
              </strong>
              <span>{selectedHarness().role}</span>
            </div>
          </div>
        </Match>

        <Match when={tab() === "projects"}>
          <div>
            <div
              class="wf-chart-bars"
              role="group"
              aria-label={isEn() ? "Distribution by sanitized project" : "按脱敏项目归属的分布"}
            >
              <For each={projectList()}>
                {(proj, index) => {
                  const sum = projectTotal(proj);
                  return (
                    <button
                      type="button"
                      class="wf-chart-bar-row"
                      aria-pressed={selectedProjectIdx() === index()}
                      onClick={() => setSelectedProjectIdx(index())}
                    >
                      <span>{proj.label}</span>
                      <span class="wf-chart-track" aria-hidden="true">
                        <For each={HARNESS_ORDER}>
                          {(hid) => {
                            const count = proj.counts[hid] ?? 0;
                            return (
                              <Show when={count > 0}>
                                <span
                                  class="wf-chart-fill"
                                  style={{
                                    width: `${(count / maxProjectTotal) * 100}%`,
                                    background: HARNESS_COLOR[hid],
                                  }}
                                />
                              </Show>
                            );
                          }}
                        </For>
                      </span>
                      <strong>{sum}</strong>
                    </button>
                  );
                }}
              </For>
            </div>
            <div class="wf-chart-legend">
              <For each={harnessList()}>
                {(item) => (
                  <span>
                    <i class="wf-chart-dot" style={{ background: HARNESS_COLOR[item.id] }} />
                    {item.label}
                  </span>
                )}
              </For>
            </div>
            <div class="wf-chart-detail" aria-live="polite">
              <strong>
                {isEn()
                  ? `${selectedProject().label}: ${projectTotal(selectedProject())} sessions`
                  : `${selectedProject().label}：共 ${projectTotal(selectedProject())} 个会话`}
              </strong>
              <span>
                {HARNESS_ORDER.filter((hid) => (selectedProject().counts[hid] ?? 0) > 0)
                  .map((hid) => {
                    const label = harnessList().find((h) => h.id === hid)?.label ?? hid;
                    return `${label} ${selectedProject().counts[hid]}`;
                  })
                  .join(" · ")}
              </span>
            </div>
          </div>
        </Match>

        <Match when={tab() === "timeline"}>
          <div>
            <div
              class="wf-chart-bars"
              role="group"
              aria-label={isEn() ? "3-way parallel workflow timeline" : "博客三路并行工作流时间线"}
            >
              <For each={timelineList()}>
                {(step, index) => {
                  const pos = timelinePercent(step, WORKFLOW_TOTAL_MINUTES);
                  return (
                    <button
                      type="button"
                      class="wf-chart-timeline-row"
                      aria-pressed={selectedStepIdx() === index()}
                      onClick={() => setSelectedStepIdx(index())}
                    >
                      <span>{step.label}</span>
                      <span class="wf-chart-gantt-track" aria-hidden="true">
                        <span
                          class="wf-chart-gantt-bar"
                          style={{
                            left: `${pos.left}%`,
                            width: `${pos.width}%`,
                            background: KIND_COLOR[step.kind],
                          }}
                        />
                      </span>
                      <strong>{Math.max(1, step.endMin - step.startMin)}m</strong>
                    </button>
                  );
                }}
              </For>
            </div>
            <div class="wf-chart-detail" aria-live="polite">
              <strong>{selectedStep().label}</strong>
              <span>{selectedStep().detail}</span>
            </div>
          </div>
        </Match>
      </Switch>
    </div>
  );
}

export function mount(target: HTMLElement) {
  const isEn =
    target.closest("[data-lang]")?.getAttribute("data-lang") === "en" ||
    document.documentElement.lang.toLowerCase().startsWith("en");
  return render(() => <KettuStatsDemo isEn={isEn} />, target);
}
