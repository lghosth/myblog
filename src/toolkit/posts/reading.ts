import type { Post } from "./types";
import { toPostHref } from "./url";

export interface ReadingSource {
  id: string;
  href: string;
  title: string;
  date: Date;
}

type Sources = ReadonlyMap<string, ReadingSource>;

export function publicSources(posts: readonly Pick<Post, "id" | "data">[]) {
  const sources = new Map<string, ReadingSource>();
  for (const { id, data } of posts) {
    if (!data.draft && !data.encrypted) {
      sources.set(id, { id, href: toPostHref(id), title: data.title, date: data.date });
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

interface Topic {
  slug: string;
  title: string;
  description: string;
  ids: string[];
}

export function buildSeries(sources: Sources, topics: readonly Topic[]) {
  return topics.flatMap(({ ids, ...topic }) => {
    const posts = ids.flatMap((id) => sources.get(id) ?? []);
    return posts.length ? [{ ...topic, href: `/series/${topic.slug}/`, posts }] : [];
  });
}

export function seriesPosition(series: ReturnType<typeof buildSeries>, id: string) {
  for (const { title, href, posts } of series) {
    const index = posts.findIndex((p) => p.id === id);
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
