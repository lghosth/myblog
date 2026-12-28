import type { CollectionEntry } from "astro:content";

import { getPostLocale, type SiteLocale } from "@/toolkit/i18n/paths";
import { toCategoryHref, toPostHref } from "./url";

/**
 * Post 中间投影：各消费端 DTO（TransformedIndexPost / WidgetPost / RelatedPost 等）
 * 共有的基础字段。数据源始终是 CollectionEntry<"posts"> 规范数据。
 */
export interface PostProjection {
  slug: string;
  title: string;
  url: string;
  date: Date;
  /** 最深一层分类（若有） */
  category?: string;
  categoryUrl?: string;
}

export function toPostProjection(
  post: CollectionEntry<"posts">,
  locale?: SiteLocale,
): PostProjection {
  const resolvedLocale = locale ?? getPostLocale(post.id);
  const lastCategory = post.data.categories?.at(-1);

  return {
    slug: post.id,
    title: post.data.title,
    url: toPostHref(post.id, resolvedLocale),
    date: post.data.date,
    category: lastCategory,
    categoryUrl: lastCategory ? toCategoryHref(lastCategory, resolvedLocale) : undefined,
  };
}
