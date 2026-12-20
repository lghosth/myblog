import type { Post } from "./types";

type Candidate = { slug: string; title: string; score: number };

/** 推荐只链接当前构建中真实存在的公开文章。兼容 0–1 和百分数两种阈值。 */
export function postRecommendations(
  post: Pick<Post, "id" | "data">,
  publicSlugs: ReadonlySet<string>,
  limit = 3,
  minSimilarity = 0.4,
) {
  if (post.data.encrypted || post.data.draft) return [];
  const candidates: Candidate[] = post.data.similarPosts ?? post.data.ai?.similarPosts ?? [];
  const threshold = minSimilarity > 1 ? minSimilarity / 100 : minSimilarity;
  return candidates
    .filter(
      (item) =>
        item.slug !== post.id &&
        publicSlugs.has(item.slug) &&
        item.title.trim() &&
        item.score >= Math.min(1, Math.max(0, threshold)),
    )
    .toSorted((a, b) => b.score - a.score)
    .slice(0, Math.min(10, Math.max(1, limit)));
}
