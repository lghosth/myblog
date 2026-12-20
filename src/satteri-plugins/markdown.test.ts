import { describe, expect, it } from "vitest";
import { markdownToHtml, mdxToJs } from "satteri";
import autoImport from "./auto-import";
import katex from "./katex";

describe("Satteri 内容渲染", () => {
  it("同步渲染行内和独立公式，无需在内容同步期间动态加载模块", async () => {
    const result = markdownToHtml("行内 $x^2$\n\n$$\ny^2\n$$", {
      features: { math: true },
      mdastPlugins: [katex()],
    });
    expect(result).not.toBeInstanceOf(Promise);
    const { html } = await result;
    expect(html.match(/class="katex"/g)).toHaveLength(2);
    expect(html).toContain('class="katex-display"');
  });

  const options = { mdastPlugins: [autoImport(["@/components/mdx/Note.astro"])] };
  it.each(["<Note />", "<Note>提示</Note>\n\n# 标题", "# 标题\n\n<Note />"])(
    "复用插件时，每份 MDX 仅导入一次组件：%s",
    async (input) => {
      const result = await mdxToJs(input, options);
      expect(result.code.match(/import Note from/g)).toHaveLength(1);
      expect(result.code).toContain("@/components/mdx/Note.astro");
    },
  );

  it("不向普通 Markdown 注入组件", async () => {
    const result = await markdownToHtml("# 标题", options);
    expect(result.html.trim()).toBe("<h1>标题</h1>");
  });
});
