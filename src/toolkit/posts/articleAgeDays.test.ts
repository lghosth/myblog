import { expect, it } from "vitest";
import { articleAgeDays, articleDates } from "./articleAgeDays";

it("满 181 天才触发 180 天的提醒", () => {
  const date = new Date("2026-01-01T00:00:00+08:00");
  const boundary = date.getTime() + 181 * 86_400_000;
  expect(articleAgeDays(date, 180, boundary - 1)).toBeUndefined();
  expect(articleAgeDays(date, 180, boundary)).toBe(181);
  expect(articleAgeDays(date, 180, 0)).toBeUndefined();
});

it("修订必须晚于首发，不能充当复验", () => {
  const date = new Date("2026-01-01");
  for (const updated of [date, new Date("2025-12-31")]) {
    expect(articleDates({ date, updated }).updated).toBeUndefined();
  }
  const updated = new Date("2026-01-01T16:00Z");
  expect(articleDates({ date, updated })).toEqual({ date, updated, verifiedAt: undefined });
});

it("只接受从首发至今的复验，按实际时刻计算完整天数", () => {
  const date = new Date("2026-01-01");
  const verifiedAt = new Date("2026-02-01T03:00:00+08:00");
  const now = verifiedAt.getTime() + 181 * 86_400_000;
  for (const invalid of [new Date(0), new Date(now + 1)]) {
    expect(articleDates({ date, verifiedAt: invalid }, now).verifiedAt).toBeUndefined();
  }
  const dates = articleDates({ date, verifiedAt }, now);
  expect(dates.verifiedAt).toEqual(verifiedAt);
  expect(articleAgeDays(dates.verifiedAt!, 180, now - 1)).toBeUndefined();
  expect(articleAgeDays(dates.verifiedAt!, 180, now)).toBe(181);
});
