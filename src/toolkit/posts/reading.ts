import {
  filterPostsByLocale,
  localePath,
  stripPostLocalePrefix,
  type SiteLocale,
} from "@/toolkit/i18n/paths";
import type { Post } from "./types";
import { toPostHref } from "./url";

export interface ReadingSource {
  id: string;
  href: string;
  title: string;
  date: Date;
}

type Sources = ReadonlyMap<string, ReadingSource>;

export function publicSources(posts: readonly Pick<Post, "id" | "data">[], locale?: SiteLocale) {
  const scoped = locale ? filterPostsByLocale(posts, locale) : posts;
  const sources = new Map<string, ReadingSource>();
  for (const { id, data } of scoped) {
    if (!data.draft && !data.encrypted) {
      sources.set(id, { id, href: toPostHref(id, locale), title: data.title, date: data.date });
    }
  }
  return sources;
}

export function sourcedItems<T extends { source: string }>(sources: Sources, items: readonly T[]) {
  return items.flatMap(({ source: id, ...item }) => {
    const source = sources.get(id);
    return source ? [{ ...item, source }] : [];
  });
}

export interface Topic {
  slug: string;
  title: string;
  description: string;
  en?: {
    title: string;
    description: string;
  };
  ids: string[];
}

export function buildSeries(
  sources: Sources,
  topics: readonly Topic[],
  locale: SiteLocale = "zh-CN",
) {
  // 允许英文集合以逻辑 slug（剥离 en/）匹配 topic.ids
  const byLogicalId = new Map<string, ReadingSource>();
  for (const source of sources.values()) {
    byLogicalId.set(stripPostLocalePrefix(source.id), source);
  }

  return topics.flatMap(({ ids, en, ...topic }) => {
    const posts = ids.flatMap((id) => sources.get(id) ?? byLogicalId.get(id) ?? []);
    if (!posts.length) return [];
    const localizedTitle = locale === "en" && en?.title ? en.title : topic.title;
    const localizedDescription =
      locale === "en" && en?.description ? en.description : topic.description;
    return [
      {
        slug: topic.slug,
        title: localizedTitle,
        description: localizedDescription,
        href: localePath(`/series/${topic.slug}/`, locale),
        posts,
      },
    ];
  });
}

export function seriesPosition(series: ReturnType<typeof buildSeries>, id: string) {
  const logical = stripPostLocalePrefix(id);
  for (const { title, href, posts } of series) {
    const index = posts.findIndex((p) => p.id === id || stripPostLocalePrefix(p.id) === logical);
    if (index !== -1) {
      return {
        title,
        href,
        position: index + 1,
        total: posts.length,
        previous: posts[index - 1],
        next: posts[index + 1],
      };
    }
  }
  return undefined;
}
