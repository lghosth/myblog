import type { CollectionEntry } from "astro:content";
import { toPostHref } from "@/toolkit/posts/url";

const DEFAULT_FEED_LIMIT = 50;

export interface FeedItem {
  title: string;
  url: string;
  id: string;
  description: string;
  published: Date;
  updated: Date;
  categories: string[];
}

function uniqueStrings(values: (string | null | undefined)[]): string[] {
  return [
    ...new Set(
      values.flatMap((value) => {
        const trimmed = value?.trim();
        return trimmed ? [trimmed] : [];
      }),
    ),
  ];
}

export function createFeedItems(
  posts: CollectionEntry<"posts">[],
  site: URL,
  limit = DEFAULT_FEED_LIMIT,
): FeedItem[] {
  return (
    posts
      .filter((post) => !post.data.draft)
      // 加密文章构建后内容为密文，订阅端无法解密阅读；且无 description 时
      // 会回退到 post.body 明文摘要（把正文前 150 字符泄露进订阅源）。
      // 因此整篇从订阅源排除（同步自上游安全修复）。
      .filter((post) => !post.data.encrypted)
      .toSorted(
        (a, b) =>
          (b.data.updated ?? b.data.date).getTime() - (a.data.updated ?? a.data.date).getTime(),
      )
      .slice(0, limit)
      .map((post) => {
        const url = new URL(toPostHref(post.id), site).toString();

        return {
          title: post.data.title,
          url,
          id: url,
          // 无 description 时回退到正文前 150 字符摘要（同步自上游）
          description:
            post.data.description || (post.body ?? "").slice(0, 150).replace(/\s+/g, " ").trim(),
          published: post.data.date,
          updated: post.data.updated ?? post.data.date,
          categories: uniqueStrings([...(post.data.categories ?? []), ...(post.data.tags ?? [])]),
        };
      })
  );
}

export function getFeedUpdatedDate(items: FeedItem[]): Date {
  return items[0]?.updated ?? new Date(0);
}
