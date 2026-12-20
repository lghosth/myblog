/** 只在发布后的完整天数超过阈值时显示提醒。 */
export function articleAgeDays(date: Date, maxAgeDays: number, now = Date.now()) {
  const days = Math.floor((now - date.getTime()) / 86_400_000);
  return days > maxAgeDays ? days : undefined;
}
