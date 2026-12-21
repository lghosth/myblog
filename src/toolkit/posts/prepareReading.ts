import { cleanMarkdown } from "./markdown";
import { publicSources } from "./reading";
import type { Post } from "./types";

// 只摘取原文候选句。作者在写作阶段校订释义与步骤，构建和浏览时均不再推断。
export function prepareReading(
  posts: Pick<Post, "id" | "data" | "body" | "filePath">[],
  target?: string,
) {
  const sources = publicSources(posts);
  const ids = new Set(sources.keys());
  const visible = posts.filter((p) => !p.data.draft && !p.data.encrypted && ids.has(p.id));
  return visible
    .filter((p) => !target || target === p.id)
    .map((post) => {
      const { id, data } = post;
      const tags = data.tags ?? [];
      const { paragraphs, headings, snippets } = cleanMarkdown(
        post.body ?? "",
        !!post.filePath?.endsWith(".mdx"),
        new URL(sources.get(id)!.href, "https://localhost"),
        ids,
      );
      const prose = paragraphs
        .flatMap((line) => line.split(/(?<=[。！？])|\n/))
        .filter((sentence) => sentence.length >= 12 && sentence.length <= 150);
      const terms = Object.fromEntries(
        tags.flatMap((tag) => {
          const mentions = prose.filter((line) => line.includes(tag));
          const evidence =
            mentions.find((line) => line.includes(tag + " 是") || line.includes(tag + "是")) ??
            mentions[0];
          return evidence ? [[tag, evidence]] : [];
        }),
      );
      const points = [...new Set(Object.values<string>(terms).concat(prose))].slice(0, 3);
      const similarPosts = visible
        .flatMap((other) => {
          if (other.id === id) return [];
          const otherTags = other.data.tags ?? [];
          const shared = tags.filter((tag) => otherTags.includes(tag));
          if (!shared.length) return [];
          return [
            {
              slug: other.id,
              title: other.data.title,
              score: shared.length / Math.min(tags.length, otherTags.length),
            },
          ];
        })
        .toSorted((a, b) => b.score - a.score)
        .slice(0, 3);
      const checklist = snippets.length
        ? prose.filter((line) => /检查|确认|验证|安装|建议|配置|测试/.test(line)).slice(0, 4)
        : [];
      return {
        id,
        summary: data.description || points[0],
        readingGuide: {
          points,
          terms,
          advice: headings.length
            ? "建议依次阅读" +
              headings
                .slice(0, 3)
                .map((h) => "《" + h + "》")
                .join("、") +
              "。"
            : "先读导言，再对照文中例子。",
          ...(checklist.length ? { checklist } : {}),
        },
        similarPosts,
      };
    });
}
