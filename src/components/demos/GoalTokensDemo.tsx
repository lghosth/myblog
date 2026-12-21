import { createMemo, createSignal, For, Show } from "solid-js";
import { render } from "solid-js/web";
import {
  GOAL_CURVES,
  GOAL_TOTAL_TOKENS,
  polylinePoints,
  scaleLinear,
} from "@/toolkit/demos/workflowCharts";
import "./workflow-charts.css";

type View = "taskA" | "taskB" | "totals";

const SVG_W = 560;
const SVG_H = 220;
const PAD = { top: 24, right: 24, bottom: 36, left: 48 };
const PLOT_W = SVG_W - PAD.left - PAD.right;
const PLOT_H = SVG_H - PAD.top - PAD.bottom;
const Y_MAX = 85;
const SUB_SESSION_REF = 2; // 独立子会话典型上下文约 2 万 token

export default function GoalTokensDemo() {
  const [view, setView] = createSignal<View>("taskA");
  const [activeIndex, setActiveIndex] = createSignal(5);

  const curve = createMemo(() => {
    const current = view();
    return current === "totals" ? null : GOAL_CURVES[current];
  });

  const coords = createMemo(() => {
    const current = curve();
    if (!current) return [];
    const last = Math.max(1, current.points.length - 1);
    return current.points.map((point, index) => ({
      step: point.step,
      compacted: point.compacted,
      index,
      x: PAD.left + (index / last) * PLOT_W,
      y: scaleLinear(point.tokensWan, Y_MAX, PAD.top + PLOT_H, PAD.top),
    }));
  });

  const line = createMemo(() => polylinePoints(coords()));
  const refY = scaleLinear(SUB_SESSION_REF, Y_MAX, PAD.top + PLOT_H, PAD.top);
  const selectedPoint = createMemo(() => {
    const list = curve()?.points ?? [];
    if (!list.length) return null;
    return list[Math.min(activeIndex(), list.length - 1)];
  });
  const selectedTotal = createMemo(
    () => GOAL_TOTAL_TOKENS[Math.min(activeIndex(), GOAL_TOTAL_TOKENS.length - 1)],
  );

  function switchView(next: View) {
    setView(next);
    if (next === "taskA") setActiveIndex(5);
    else if (next === "taskB") setActiveIndex(4);
    else setActiveIndex(3);
  }

  return (
    <div class="wf-chart-box">
      <p class="wf-chart-intro">
        数据来自第二阶段复盘的本地日志。切换视图或点击节点，对比单线程滚雪球与独立子会话量级。
      </p>
      <div class="wf-chart-tabs" role="group" aria-label="选择图表视图">
        <button type="button" aria-pressed={view() === "taskA"} onClick={() => switchView("taskA")}>
          任务 A 上下文曲线
        </button>
        <button type="button" aria-pressed={view() === "taskB"} onClick={() => switchView("taskB")}>
          任务 B 上下文曲线
        </button>
        <button
          type="button"
          aria-pressed={view() === "totals"}
          onClick={() => switchView("totals")}
        >
          累计扫描总 Token
        </button>
      </div>

      <Show
        when={view() !== "totals" && curve()}
        fallback={
          <div>
            <div class="wf-chart-bars" role="group" aria-label="累计扫描总 token 列表">
              <For each={GOAL_TOTAL_TOKENS}>
                {(item, index) => (
                  <button
                    type="button"
                    class="wf-chart-bar-row"
                    aria-pressed={activeIndex() === index()}
                    onClick={() => setActiveIndex(index())}
                  >
                    <span>{item.label}</span>
                    <span class="wf-chart-track" aria-hidden="true">
                      <span
                        class="wf-chart-fill"
                        style={{
                          width: `${Math.max(4, (item.totalYi / 7) * 100)}%`,
                          background: item.totalYi >= 5 ? "var(--wf-warn)" : "var(--wf-codex)",
                        }}
                      />
                    </span>
                    <strong>{item.totalYi.toFixed(2)} 亿</strong>
                  </button>
                )}
              </For>
            </div>
            <Show when={selectedTotal()}>
              {(item) => (
                <div class="wf-chart-detail" aria-live="polite">
                  <strong>
                    {item().label}（{item().duration}）：累计扫描 {item().totalYi.toFixed(2)} 亿
                    token
                  </strong>
                  <span>{item().note}</span>
                </div>
              )}
            </Show>
          </div>
        }
      >
        {(current) => (
          <div>
            <svg
              class="wf-chart-svg"
              viewBox={`0 0 ${SVG_W} ${SVG_H}`}
              role="img"
              aria-label={current().title}
            >
              <For each={[0, 20, 40, 60, 80]}>
                {(tick) => {
                  const y = scaleLinear(tick, Y_MAX, PAD.top + PLOT_H, PAD.top);
                  return (
                    <g>
                      <line
                        class="wf-chart-gridline"
                        x1={PAD.left}
                        y1={y}
                        x2={SVG_W - PAD.right}
                        y2={y}
                      />
                      <text class="wf-chart-axis-text" x={PAD.left - 8} y={y + 4} text-anchor="end">
                        {tick}万
                      </text>
                    </g>
                  );
                }}
              </For>
              <line
                class="wf-chart-refline"
                x1={PAD.left}
                y1={refY}
                x2={SVG_W - PAD.right}
                y2={refY}
              />
              <text class="wf-chart-axis-text" x={SVG_W - PAD.right} y={refY - 5} text-anchor="end">
                独立子会话参考 (~2 万)
              </text>
              <polyline class="wf-chart-line" points={line()} />
              <For each={coords()}>
                {(pt) => {
                  const selected = () => activeIndex() === pt.index;
                  return (
                    <g style={{ cursor: "pointer" }} onClick={() => setActiveIndex(pt.index)}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={selected() ? 7 : 5}
                        class={pt.compacted ? "wf-chart-point-compacted" : "wf-chart-point"}
                      />
                      <text class="wf-chart-axis-text" x={pt.x} y={SVG_H - 12} text-anchor="middle">
                        {pt.step}
                      </text>
                    </g>
                  );
                }}
              </For>
            </svg>

            <div class="wf-chart-filters" role="group" aria-label="选择轨迹节点">
              <For each={current().points}>
                {(pt, index) => (
                  <button
                    type="button"
                    class="wf-chart-node-btn"
                    aria-pressed={activeIndex() === index()}
                    onClick={() => setActiveIndex(index())}
                  >
                    <span>{pt.step}</span>
                    <span>{pt.tokensWan}万</span>
                  </button>
                )}
              </For>
            </div>

            <Show when={selectedPoint()}>
              {(pt) => (
                <div class="wf-chart-detail" aria-live="polite">
                  <strong>
                    {pt().step} · {pt().label}：{pt().tokensWan} 万 token
                    {pt().compacted ? "（被动压缩）" : ""}
                  </strong>
                  <span>{pt().note}</span>
                </div>
              )}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}

export function mount(target: HTMLElement) {
  return render(() => <GoalTokensDemo />, target);
}
