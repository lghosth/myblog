import { createSignal } from "solid-js";

import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import {
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
  type GridComponentOption,
  type LegendComponentOption,
  type TitleComponentOption,
  type TooltipComponentOption,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import type { ComposeOption } from "echarts/core";
import type { BarSeriesOption, LineSeriesOption } from "echarts/charts";
import type { SitePostStatistics } from "@/toolkit/posts/buildSiteStatistics";
import { useECharts } from "./use-echarts";

echarts.use([
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  TitleComponent,
  CanvasRenderer,
]);

type ChartOption = ComposeOption<
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | TitleComponentOption
  | BarSeriesOption
  | LineSeriesOption
>;

type ArticleStatisticsChartsProps = Pick<
  SitePostStatistics,
  "monthlyPostCounts" | "categoryCounts" | "tagCounts"
>;

// 将主题 token 解析为实际颜色值，避免 Canvas 无法解析 CSS 变量而回退为黑色
function resolveThemeColor(token: string): string {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return token;
  }
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(token).trim();
  return value || token;
}

/** 容器实例化工厂（echarts 模块注册已在模块顶层完成） */
function initEChart(element: HTMLDivElement): echarts.ECharts {
  return echarts.init(element);
}

function ArticleStatisticsCharts(props: ArticleStatisticsChartsProps) {
  const [monthlyChartElement, setMonthlyChartElement] = createSignal<HTMLDivElement | null>(null);
  const [categoryChartElement, setCategoryChartElement] = createSignal<HTMLDivElement | null>(null);
  const [tagChartElement, setTagChartElement] = createSignal<HTMLDivElement | null>(null);

  // echarts 实例化由模块级工厂完成
  useECharts({
    container: monthlyChartElement,
    option: createMonthlyOption,
    init: () => (monthlyChartElement() ? initEChart(monthlyChartElement()!) : null),
  });
  useECharts({
    container: categoryChartElement,
    option: createCategoryOption,
    init: () => (categoryChartElement() ? initEChart(categoryChartElement()!) : null),
  });
  useECharts({
    container: tagChartElement,
    option: createTagOption,
    init: () => (tagChartElement() ? initEChart(tagChartElement()!) : null),
  });

  function createMonthlyOption(): ChartOption {
    const lineColor = resolveThemeColor("--color-purple");
    const pointColor = resolveThemeColor("--color-red");
    const titleColor = resolveThemeColor("--color-purple");
    const xAxisColor = resolveThemeColor("--color-aqua");
    const yAxisColor = resolveThemeColor("--color-purple");
    return {
      title: {
        text: "文章发布趋势",
        left: "center",
        textStyle: { color: titleColor, fontWeight: 600, fontSize: 16 },
      },
      tooltip: {
        trigger: "axis",
        backgroundColor: resolveThemeColor("--grey-1"),
        borderColor: resolveThemeColor("--color-purple"),
        textStyle: { color: resolveThemeColor("--grey-7") },
      },
      grid: { left: 36, right: 24, top: 56, bottom: 28 },
      xAxis: {
        type: "category",
        data: props.monthlyPostCounts.map((item) => item.label),
        axisLabel: {
          color: xAxisColor,
          rotate: props.monthlyPostCounts.length > 10 ? 35 : 0,
        },
        axisLine: { lineStyle: { color: resolveThemeColor("--grey-4") } },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: yAxisColor },
        splitLine: { lineStyle: { color: resolveThemeColor("--grey-3") } },
      },
      series: [
        {
          name: "文章篇数",
          type: "line",
          smooth: true,
          data: props.monthlyPostCounts.map((item) => item.count),
          lineStyle: { width: 3, color: lineColor },
          itemStyle: { color: pointColor, opacity: 1 },
          areaStyle: { color: lineColor, opacity: 0.2 },
          emphasis: {
            focus: "none",
            itemStyle: { opacity: 1 },
            lineStyle: { opacity: 1 },
            areaStyle: { opacity: 0.3 },
          },
        },
      ],
    };
  }

  function createCategoryOption(): ChartOption {
    const topCategories = props.categoryCounts.slice(0, 10);
    const palette = [
      resolveThemeColor("--color-red"),
      resolveThemeColor("--color-orange"),
      resolveThemeColor("--color-yellow"),
      resolveThemeColor("--color-pink"),
      resolveThemeColor("--color-purple"),
      resolveThemeColor("--color-blue"),
      resolveThemeColor("--color-aqua"),
      resolveThemeColor("--color-green"),
    ];
    const titleColor = resolveThemeColor("--color-red");
    const xAxisColor = resolveThemeColor("--color-orange");
    const yAxisColor = resolveThemeColor("--color-pink");
    return {
      color: palette,
      title: {
        text: "文章分类分布",
        left: "center",
        textStyle: { color: titleColor, fontWeight: 600, fontSize: 16 },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: resolveThemeColor("--grey-1"),
        borderColor: resolveThemeColor("--color-orange"),
        textStyle: { color: resolveThemeColor("--grey-7") },
      },
      grid: { left: 56, right: 16, top: 56, bottom: 22 },
      xAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: xAxisColor },
        splitLine: { lineStyle: { color: resolveThemeColor("--grey-3") } },
      },
      yAxis: {
        type: "category",
        data: topCategories.map((item) => item.name),
        axisLabel: { color: yAxisColor },
        axisLine: { lineStyle: { color: resolveThemeColor("--grey-4") } },
      },
      series: [
        {
          name: "文章篇数",
          type: "bar",
          data: topCategories.map((item) => item.count),
          barWidth: "52%",
          colorBy: "data",
          itemStyle: { borderRadius: [0, 6, 6, 0], opacity: 1 },
          emphasis: { focus: "none", itemStyle: { opacity: 1 } },
        },
      ],
    };
  }

  function createTagOption(): ChartOption {
    const topTags = props.tagCounts.slice(0, 16);
    const palette = [
      resolveThemeColor("--color-blue"),
      resolveThemeColor("--color-aqua"),
      resolveThemeColor("--color-green"),
      resolveThemeColor("--color-yellow"),
      resolveThemeColor("--color-orange"),
      resolveThemeColor("--color-red"),
      resolveThemeColor("--color-pink"),
      resolveThemeColor("--color-purple"),
    ];
    const titleColor = resolveThemeColor("--color-blue");
    const xAxisColor = resolveThemeColor("--color-aqua");
    const yAxisColor = resolveThemeColor("--color-blue");
    return {
      color: palette,
      title: {
        text: "文章标签分布",
        left: "center",
        textStyle: { color: titleColor, fontWeight: 600, fontSize: 16 },
      },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        backgroundColor: resolveThemeColor("--grey-1"),
        borderColor: resolveThemeColor("--color-blue"),
        textStyle: { color: resolveThemeColor("--grey-7") },
      },
      grid: { left: 28, right: 24, top: 56, bottom: 36 },
      xAxis: {
        type: "category",
        data: topTags.map((item) => item.name),
        axisLabel: {
          color: xAxisColor,
          rotate: topTags.length > 8 ? 28 : 0,
        },
        axisLine: { lineStyle: { color: resolveThemeColor("--grey-4") } },
      },
      yAxis: {
        type: "value",
        minInterval: 1,
        axisLabel: { color: yAxisColor },
        splitLine: { lineStyle: { color: resolveThemeColor("--grey-3") } },
      },
      series: [
        {
          name: "文章篇数",
          type: "bar",
          data: topTags.map((item) => item.count),
          barWidth: "56%",
          colorBy: "data",
          itemStyle: { borderRadius: [6, 6, 0, 0], opacity: 1 },
          emphasis: { focus: "none", itemStyle: { opacity: 1 } },
        },
      ],
    };
  }

  return (
    <section class="chart-section">
      <div class="chart-card">
        <div ref={setMonthlyChartElement} class="chart-canvas"></div>
      </div>

      <div class="chart-grid">
        <div class="chart-card">
          <div ref={setCategoryChartElement} class="chart-canvas"></div>
        </div>
        <div class="chart-card">
          <div ref={setTagChartElement} class="chart-canvas"></div>
        </div>
      </div>
    </section>
  );
}

export default ArticleStatisticsCharts;
