import { contentDateParts } from "./contentDate";

interface ArchivePostLike {
  data: {
    date: Date;
  };
}

export interface ArchiveTimelineItem<TPost extends ArchivePostLike> {
  post: TPost;
  year: number;
  month: number;
  showMonthSection: boolean;
  monthPostCount: number;
}

export function buildArchiveTimeline<TPost extends ArchivePostLike>(
  posts: TPost[],
): ArchiveTimelineItem<TPost>[] {
  if (posts.length === 0) {
    return [];
  }

  const monthCounts = posts.reduce((acc, post) => {
    const { year, month } = contentDateParts(post.data.date);
    const key = `${year}-${month}`;
    acc.set(key, (acc.get(key) || 0) + 1);
    return acc;
  }, new Map<string, number>());

  let previousMonthKey = "";

  return posts.map((post) => {
    const date = post.data.date;
    const { year, month } = contentDateParts(date);
    const monthKey = `${year}-${month}`;
    const showMonthSection = monthKey !== previousMonthKey;

    previousMonthKey = monthKey;

    return {
      post,
      year,
      month,
      showMonthSection,
      monthPostCount: monthCounts.get(monthKey) || 0,
    };
  });
}
