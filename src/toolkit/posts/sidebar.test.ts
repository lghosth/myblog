import { describe, expect, it } from "vitest";
import { createSidebarPosts, latestSidebarMoment } from "./sidebar";

const post = {
  id: "post name",
  body: "不应发送的全文",
  filePath: "src/posts/example.mdx",
  data: {
    title: "文章",
    date: new Date(),
    encrypted: false,
    description: "短描述",
    password: "private",
    tags: ["标签"],
  },
};

describe("右侧栏构建数据", () => {
  it("只传卡片所需的字段，排除草稿和加密文章", () => {
    const posts = createSidebarPosts([
      post,
      { ...post, data: { ...post.data, draft: true } },
      { ...post, data: { ...post.data, encrypted: true } },
    ]);
    expect(posts).toEqual([{ href: "/posts/post%20name/", title: "文章", description: "短描述" }]);
  });
  it("限制标题、描述和回退摘要的长度，保留完整 Unicode 字符", () => {
    const prefix = "文".repeat(41) + "🦊";
    const cards = createSidebarPosts([
      { ...post, data: { ...post.data, title: "T".repeat(27), description: prefix + "内容" } },
      { ...post, body: prefix + "剩余正文", data: { ...post.data, description: "" } },
      { ...post, body: prefix, data: { ...post.data, description: undefined } },
    ]);
    expect(cards[0].title).toBe("T".repeat(26) + "...");
    expect(cards.map((c) => c.description)).toEqual([prefix + "...", prefix + "...", prefix]);
  });
  it("只选最新动态并清理标签、空白和多余正文", () => {
    const date = new Date("2026-07-01");
    expect(latestSidebarMoment([])).toBeUndefined();
    expect(
      latestSidebarMoment([
        { data: { date: new Date("2030-01-01"), draft: true }, body: "动态草稿" },
        { data: { date: new Date("2026-01-01") }, body: "旧消息" },
        { data: { date }, body: "<p>新\n  消息</p>" + "文".repeat(100) },
        { data: { date: new Date("2026-05-01") }, body: "其他消息" },
      ]),
    ).toEqual({ date, excerpt: "新 消息" + "文".repeat(34) + "..." });
  });
});
