import { describe, expect, it } from "vitest";
import { cleanMarkdown, contentIndex, exportHref, exportPaths } from "./markdown";
import { prepareReading } from "./prepareReading";

const site = new URL("https://blog.example/");
const base = new URL("/posts/current/", site);
const ids = new Set(["current", "folder/中文"]);
const convert = (source: string) => cleanMarkdown(source, true, base, ids);

describe("静态 Markdown", () => {
  it("移除 frontmatter、导入、表达式与演示，保留嵌套组件的正文和链接", () => {
    const { markdown } = convert(
      [
        "---",
        "password: PrivateCanary",
        "---",
        'import Demo from "./PrivateCanary"',
        "",
        'export const title = "PrivateCanary"',
        "",
        "## 示例",
        "",
        '<Note title="注意">',
        '  内容 💡 <a href="/posts/folder/中文/">原文</a> {title}',
        "</Note>",
        "",
        '<Tabs><Tab label="终端">按 <Kbd>Enter</Kbd></Tab></Tabs>',
        "",
        '<img alt="配图" src="/images/test.webp" />',
        "",
        '<TechnicalDemo name="tmux" title="PrivateCanary" />',
      ].join("\n"),
    );
    expect(markdown).toContain("> **注意**");
    expect(markdown).toContain(
      "内容 💡 [原文](https://blog.example/posts/folder/%E4%B8%AD%E6%96%87/)",
    );
    expect(markdown).toContain("**终端**");
    expect(markdown).toContain("按 `Enter`");
    expect(markdown).toContain("![配图](https://blog.example/images/test.webp)");
    expect(markdown).not.toMatch(/PrivateCanary|import |export |\{title\}|<\/?\w/);
  });

  it("保留表格、内联实体、围栏里的 JSX、脚本和嵌套反引号", () => {
    const code = "export const x = <Note>{n}</Note>;\n// ```";
    const result = convert(
      "## 示例\n\n| 标签 |\n| --- |\n| <code>[cli&#58;dir]</code> |\n\n~~~~tsx meta\n" +
        code +
        "\n~~~~",
    );
    expect(result.markdown).toContain("| `[cli:dir]` |");
    expect(result.markdown).toContain("````tsx\n" + code + "\n````");
    expect(result.snippets).toEqual(["## 1. 示例\n\n````tsx\n" + code + "\n````"]);
    expect(result.paragraphs).toHaveLength(0);
  });

  it("普通 Markdown 保留字面花括号并展开引用，屏蔽私密链接与畸形转义", () => {
    const { markdown } = cleanMarkdown(
      "变量 {path} [资料][a] [不可见][b] [坏链接](/posts/%xx/)\n\n[a]: /about/\n[b]: /posts/locked/",
      false,
      base,
      ids,
    );
    expect(markdown).toContain("变量 {path} [资料](https://blog.example/about/)");
    expect(markdown).not.toMatch(/locked|不可见|%xx/);
    expect(exportHref("folder/中文")).toBe("/markdown/folder/%E4%B8%AD%E6%96%87.md");
  });
});

const data = { title: "当前文章", date: new Date("2026-01-01"), encrypted: false, tags: ["终端"] };
const posts = [
  {
    id: "current",
    data,
    body: "## 配置\n\n建议检查终端目录与环境配置是否一致。\n\n```sh\npwd\n```",
  },
  {
    id: "other",
    data: { ...data, title: "相关文章" },
    body: "另一篇终端文章，介绍不同环境中的使用方法。",
  },
  { id: "current", data: { ...data, draft: true, title: "PrivateCanary" }, body: "PrivateCanary" },
  ...[{ draft: true }, { encrypted: true }].map((flags, index) => ({
    id: "PrivateCanary" + index,
    data: { ...data, ...flags, title: "PrivateCanary", description: "PrivateCanary" },
    body: "PrivateCanary\n\n```sh\nPrivateCanary\n```",
  })),
];

describe("公开内容边界", () => {
  it("导出、代码、索引、离线指南和推荐只使用公开原文", () => {
    const markdown = exportPaths(posts, "markdown", site.href);
    const code = exportPaths(posts, "code", site.href);
    const index = contentIndex(posts, site, "测试站");
    const guides = prepareReading(posts);
    expect(markdown.map((item) => item.params.slug)).toEqual(["current", "other"]);
    expect(code.map((item) => item.params.slug)).toEqual(["current"]);
    expect(index).toContain("[当前文章](https://blog.example/markdown/current.md)");
    expect(guides[0].readingGuide.terms).toHaveProperty("终端");
    expect(guides[0].readingGuide.checklist).toHaveLength(1);
    expect(guides[0].similarPosts).toEqual([{ slug: "other", title: "相关文章", score: 1 }]);
    expect(guides[1].readingGuide.checklist).toBeUndefined();
    expect(prepareReading(posts, "PrivateCanary1")).toEqual([]);
    expect(JSON.stringify({ markdown, code, index, guides })).not.toContain("PrivateCanary");
  });
});
