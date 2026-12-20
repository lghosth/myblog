// 文章和动态的 YYYY-MM-DD 会解析为 UTC 零点。用同一日历显示和分组，
// 避免在西半球构建或水合时日期回退。访客本地日历不使用这里的规则。
export function contentDateParts(date: Date) {
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function isoContentDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function contentMonthDay(date: Date): string {
  return isoContentDate(date).slice(5);
}

export function formatContentDate(
  date: Date,
  locale: string,
  options: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" },
): string {
  return date.toLocaleString(locale, { ...options, timeZone: "UTC" });
}
