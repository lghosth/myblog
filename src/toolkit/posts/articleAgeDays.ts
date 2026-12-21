interface ArticleDates {
  date: Date;
  updated?: Date;
  verifiedAt?: Date;
}

/** 修订不代表实际复验。排除早于首发或尚未发生的复验记录。 */
export function articleDates({ date, updated, verifiedAt }: ArticleDates, now = Date.now()) {
  return {
    date,
    updated: updated && updated > date ? updated : undefined,
    verifiedAt:
      verifiedAt && verifiedAt >= date && verifiedAt.getTime() <= now ? verifiedAt : undefined,
  };
}

/** 从实际复验或首发算起，完整天数超过阈值时显示提醒。 */
export function articleAgeDays(date: Date, maxAgeDays: number, now = Date.now()) {
  const days = Math.floor((now - date.getTime()) / 86_400_000);
  return days > maxAgeDays ? days : undefined;
}
