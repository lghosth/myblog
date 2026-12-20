import { expect, it } from "vitest";
import { articleAgeDays } from "./articleAgeDays";

it("满 181 天才触发 180 天的提醒", () => {
  const date = new Date("2026-01-01T00:00:00+08:00");
  const boundary = date.getTime() + 181 * 86_400_000;
  expect(articleAgeDays(date, 180, boundary - 1)).toBeUndefined();
  expect(articleAgeDays(date, 180, boundary)).toBe(181);
  expect(articleAgeDays(date, 180, 0)).toBeUndefined();
});
