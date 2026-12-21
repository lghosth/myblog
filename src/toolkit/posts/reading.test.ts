import { describe, expect, it } from "vitest";
import { buildSeries, publicSources, seriesPosition, sourcedItems } from "./reading";
import { buildBacklinks } from "./backlinks";

const post = (id: string) => ({
  id,
  data: { title: id, date: new Date("2026-04-24"), encrypted: false },
});
const posts = [
  post("end"),
  post("开篇"),
  { id: "draft", data: { ...post("draft").data, draft: true } },
  { id: "locked", data: { ...post("locked").data, encrypted: true } },
  post("other"),
];
const sources = publicSources(posts);
const topic = {
  slug: "demo",
  title: "示例",
  description: "介绍",
  ids: ["开篇", "draft", "locked", "end"],
};

describe("公开阅读目录", () => {
  it("按指定顺序连续编号，跳过非公开文章和空专题", () => {
    const series = buildSeries(sources, [
      topic,
      { ...topic, slug: "hidden", ids: ["draft", "locked"] },
    ]);
    expect(series).toHaveLength(1);
    expect(series[0].posts.map((p) => p.id)).toEqual(["开篇", "end"]);
    expect(seriesPosition(series, "开篇")).toMatchObject({
      position: 1,
      total: 2,
      next: { id: "end" },
    });
    expect(seriesPosition(series, "开篇")?.previous).toBeUndefined();
    expect(seriesPosition(series, "end")).toMatchObject({ position: 2, previous: { id: "开篇" } });
    expect(seriesPosition(series, "end")?.next).toBeUndefined();
    expect(seriesPosition(series, "other")).toBeUndefined();
    expect(JSON.stringify(series)).not.toMatch(/locked|draft/);
  });

  it("笔记和工具只保留可公开溯源的条目", () => {
    const items = sourcedItems(
      sources,
      ["开篇", "draft", "locked", "missing"].map((id) => ({ source: id, text: id })),
    );
    expect(items).toHaveLength(1);
    expect(items[0].source.href).toBe("/posts/%E5%BC%80%E7%AF%87/");
  });
});

describe("正文反向链接", () => {
  it("识别同源绝对和相对链接，按来源去重，忽略自链、代码、导航、外链及不可见端点", () => {
    const html = new Map([
      [
        "end",
        `<a href="../开篇#part">1</a><a href="https://example.org/posts/%E5%BC%80%E7%AF%87?q=1">2</a>
        <a href="/posts/end/">自己</a><a href="/posts/locked/">私密</a><a href="/posts/draft/">草稿</a>
        <code><a href="/posts/other/">示例</a></code><pre><a href="/posts/other/">示例</a></pre>
        <nav><a href="/posts/other/">翻页</a></nav><a href="//other.org/posts/other/">外链</a>
        <a href="https://[">坏地址</a><a href="/posts/%zz/">编码错误</a>`,
      ],
      ["other", '<a href="https://example.org/posts/end/?a#b">来源</a>'],
      ["draft", '<a href="/posts/end/">草稿</a>'],
      ["locked", '<a href="/posts/end/">私密</a>'],
    ]);
    const links = buildBacklinks(sources, html, "https://example.org/");
    expect([...links.keys()].toSorted()).toEqual(["end", "开篇"]);
    expect(links.get("开篇")).toEqual([sources.get("end")]);
    expect(links.get("end")).toEqual([sources.get("other")]);
  });
});

it("反链逐段解码特殊字符，编码斜杠不能变成目录分隔符", () => {
  const id = "笔记/C++?#%";
  const entries = publicSources([post("start"), post(id), post("guide/intro"), post("a+b")]);
  const html = new Map([
    [
      "start",
      `
    <a href="${entries.get(id)!.href}?from=post#part">保留字符</a>
    <a href="/posts/a+b/">原始加号</a>
    <a href="/posts/a%2Bb/">编码加号</a>
    <a href="/posts/guide%2Fintro/">编码分隔符</a>
    <a href="/posts/a%252Bb/">不能重复解码</a>
  `,
    ],
  ]);
  const links = buildBacklinks(entries, html, "https://example.org/");
  expect([...links.keys()]).toEqual([id, "a+b"]);
  expect(links.get("a+b")).toEqual([entries.get("start")]);
});
