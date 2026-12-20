import { describe, expect, it } from "vitest";
import { postRecommendations } from "./postRecommendations";

const items = [
  { slug: "current", title: "本文", score: 1 },
  { slug: "private", title: "未公开", score: 1 },
  { slug: "low", title: "低分", score: 0.1 },
  { slug: "a", title: "文章 A", score: 0.4 },
  { slug: "b", title: "文章 B", score: 0.9 },
];
const slugs = new Set(["current", "low", "a", "b"]);
const data = { title: "本文", date: new Date(), encrypted: false, similarPosts: items };
describe("本地文章推荐", () => {
  it("仅展示其他公开文章，按分数降序截断", () => {
    expect(postRecommendations({ id: "current", data }, slugs)).toEqual([items[4], items[3]]);
    expect(postRecommendations({ id: "current", data }, slugs, 1, 40)).toEqual([items[4]]);
  });
  it("嵌套推荐兼容百分数阈值", () => {
    const nested = { ...data, similarPosts: undefined, ai: { similarPosts: items } };
    expect(postRecommendations({ id: "current", data: nested }, slugs, 3, 65)).toEqual([items[4]]);
  });
  it("草稿和加密文章不使用推荐", () => {
    for (const flags of [{ draft: true }, { encrypted: true }]) {
      expect(postRecommendations({ id: "current", data: { ...data, ...flags } }, slugs)).toEqual(
        [],
      );
    }
  });
});
