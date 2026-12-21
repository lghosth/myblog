import { describe, expect, it } from "vitest";
import {
  GOAL_CURVES,
  KETTU_DAILY,
  KETTU_HARNESS,
  KETTU_PROJECTS,
  WORKFLOW_PARALLEL_TIMELINE,
  polylinePoints,
  projectTotal,
  scaleLinear,
  summarizeDaily,
  summarizeHarness,
  timelinePercent,
} from "./workflowCharts";

describe("workflowCharts helpers", () => {
  it("keeps daily and harness aggregates consistent with 169 sessions / 54 children", () => {
    const daily = summarizeDaily(KETTU_DAILY);
    expect(daily.days).toBe(18);
    expect(daily.total).toBe(169);
    expect(daily.child).toBe(54);
    expect(daily.peak?.date).toBe("12-16");
    expect(daily.peak?.total).toBe(33);

    expect(KETTU_HARNESS.reduce((s, h) => s + h.total, 0)).toBe(169);
    expect(KETTU_HARNESS.reduce((s, h) => s + h.child, 0)).toBe(54);
    expect(KETTU_PROJECTS.reduce((s, p) => s + projectTotal(p), 0)).toBe(169);
  });

  it("computes linear scale and clamps bounds safely", () => {
    expect(scaleLinear(0, 100, 10, 110)).toBe(10);
    expect(scaleLinear(50, 100, 10, 110)).toBe(60);
    expect(scaleLinear(150, 100, 10, 110)).toBe(110);
    expect(scaleLinear(-5, 100, 10, 110)).toBe(10);
    expect(scaleLinear(20, 0, 10, 110)).toBe(10);
  });

  it("formats SVG polyline coordinates cleanly", () => {
    expect(
      polylinePoints([
        { x: 12.34, y: 56.78 },
        { x: 80, y: 20.04 },
      ]),
    ).toBe("12.3,56.8 80.0,20.0");
  });

  it("summarizes harness standalone counts and shares", () => {
    const codex = summarizeHarness(KETTU_HARNESS[0], 169);
    expect(codex.standalone).toBe(49);
    expect(codex.sharePct).toBeCloseTo(53.3, 1);
    expect(codex.childPct).toBe(46);

    const zero = summarizeHarness({ id: "pi", label: "Pi", total: 0, child: 0, role: "" }, 0);
    expect(zero).toEqual({ standalone: 0, sharePct: 0, childPct: 0 });
  });

  it("computes visible minimum width for short timeline gates", () => {
    const gate = timelinePercent(WORKFLOW_PARALLEL_TIMELINE[0]);
    expect(gate.left).toBe(0);
    expect(gate.width).toBeGreaterThanOrEqual(3);

    expect(GOAL_CURVES.taskA.points.some((p) => p.compacted)).toBe(true);
    expect(GOAL_CURVES.taskB.points.at(-1)?.tokensWan).toBe(78.2);
  });
});
