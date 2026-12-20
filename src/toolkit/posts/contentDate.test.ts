import { describe, expect, it } from "vitest";
import {
  contentDateParts,
  contentMonthDay,
  formatContentDate,
  isoContentDate,
} from "./contentDate";
import { buildArchiveTimeline } from "./buildArchiveTimeline";

describe("内容日期与归档统一使用 UTC", () => {
  it("日期型元数据在元旦零点仍是当年首日", () => {
    const date = new Date("2026-01-01");
    expect(contentDateParts(date)).toEqual({ year: 2026, month: 1, day: 1 });
    expect(isoContentDate(date)).toBe("2026-01-01");
    expect(contentMonthDay(date)).toBe("01-01");
    expect(
      formatContentDate(date, "zh-CN", { year: "numeric", month: "long", day: "numeric" }),
    ).toBe("2026年1月1日");
    expect(formatContentDate(date, "en-US")).toBe("01/01/2026");
  });

  it("带时区的时间按同一时刻分组，跨年时不合并月份", () => {
    const dates = [
      new Date("2026-01-01T07:59:59+08:00"),
      new Date("2025-12-31T18:00:00-06:00"),
      new Date("2026-01-31T23:59:59Z"),
    ];
    const timeline = buildArchiveTimeline(dates.map((date) => ({ data: { date } })));
    expect(
      timeline.map(({ year, month, monthPostCount, showMonthSection }) => [
        year,
        month,
        monthPostCount,
        showMonthSection,
      ]),
    ).toEqual([
      [2025, 12, 1, true],
      [2026, 1, 2, true],
      [2026, 1, 2, false],
    ]);
    expect(contentMonthDay(new Date("2024-02-29"))).toBe("02-29");
  });
});
