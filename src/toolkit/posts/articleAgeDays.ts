interface ArticleDates {
  date: Date;
  updated?: Date;
  verifiedAt?: Date;
}

// 纯日期按站点 UTC+8 的日历生效，展示和天数计算仍保留原 UTC 日期。
// Astro 将纯日期和显式 UTC 零点都解析为 Date，仅在二者有歧义的 8 小时内核对原文。
function verificationStarted(value: Date, now: number, readSource?: () => string) {
  const ahead = value.getTime() - now;
  if (ahead <= 0) return true;
  if (!readSource || ahead > 8 * 3_600_000 || value.getTime() % 86_400_000 !== 0) return false;
  const header = readSource().match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m)?.[1];
  const day = header?.match(/^verifiedAt:[ \t]*(["']?)(\d{4}-\d{2}-\d{2})\1[ \t]*(?:#.*)?$/m)?.[2];
  return day === value.toISOString().slice(0, 10);
}

/** 修订不代表实际复验。排除早于首发或尚未发生的复验记录。 */
export function articleDates(
  { date, updated, verifiedAt }: ArticleDates,
  now = Date.now(),
  readSource?: () => string,
) {
  return {
    date,
    updated: updated && updated > date ? updated : undefined,
    verifiedAt:
      verifiedAt && verifiedAt >= date && verificationStarted(verifiedAt, now, readSource)
        ? verifiedAt
        : undefined,
  };
}

/** 从实际复验或首发算起，完整天数超过阈值时显示提醒。 */
export function articleAgeDays(date: Date, maxAgeDays: number, now = Date.now()) {
  const days = Math.floor((now - date.getTime()) / 86_400_000);
  return days > maxAgeDays ? days : undefined;
}
