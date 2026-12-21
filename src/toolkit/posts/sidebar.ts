import { truncateRightSidebarText } from "../ui/rightSidebar";
import { resolveExcerpt } from "./excerpt";
import { toPostHref } from "./url";
import type { Post } from "./types";

export interface SidebarPost {
  href: string;
  title: string;
  description: string;
}

export interface SidebarMoment {
  date: Date;
  excerpt: string;
}

/** 在 Astro 端选取展示字段，避免把集合条目的正文和构建元数据序列化到每个页面。 */
export function createSidebarPosts(
  posts: readonly Pick<Post, "id" | "data" | "body">[],
): SidebarPost[] {
  const limit = 42;
  return posts
    .filter(({ data }) => !data.draft && !data.encrypted)
    .map((post) => ({
      href: toPostHref(post.id),
      title: truncateRightSidebarText(post.data.title, 26),
      // 无描述时多取一个字符，以判断是否应追加省略号。
      description: truncateRightSidebarText(resolveExcerpt(post, { length: limit + 1 }), limit),
    }));
}

export function latestSidebarMoment(
  moments: readonly { data: { date: Date; draft?: boolean }; body?: string }[],
): SidebarMoment | undefined {
  let latest: (typeof moments)[number] | undefined;
  for (const moment of moments) {
    if (moment.data.draft) continue;
    if (!latest || moment.data.date > latest.data.date) latest = moment;
  }
  if (!latest) return undefined;
  const text = (latest.body ?? "")
    .replaceAll(/<[^>]*>/g, "")
    .replaceAll(/\s+/g, " ")
    .trim();
  return { date: latest.data.date, excerpt: truncateRightSidebarText(text, 38) };
}
