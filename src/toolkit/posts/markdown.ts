import { markdownToMdast, mdxToMdast, type MdastNode } from "satteri";
import { isoContentDate } from "./contentDate";
import { publicSources } from "./reading";
import type { Post } from "./types";

type Article = Pick<Post, "id" | "data" | "body" | "filePath">;
type Format = "markdown" | "code";

export function exportHref(id: string, format: Format = "markdown") {
  const encoded = id
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.mdx?$/i, "")
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `/${format}/${encoded}.md`;
}

function fence(value: string, length: number) {
  for (const [ticks] of value.matchAll(/`+/g)) length = Math.max(length, ticks.length + 1);
  return "`".repeat(length);
}

// 保留普通 Markdown 的原始区间，只有 MDX、指令、链接和代码块需要重写。
// 只解析语法树，绝不加载导入的模块或执行表达式。
export function cleanMarkdown(
  source: string,
  mdx: boolean,
  base: URL,
  publicIds: ReadonlySet<string>,
) {
  const parse = mdx ? mdxToMdast : markdownToMdast;
  const root = parse(source, { features: { directive: true, math: true } });
  const definitions = new Map(
    root.children.flatMap((node) =>
      node.type === "definition" ? [[node.identifier, node.url] as const] : [],
    ),
  );
  const paragraphs: string[] = [];
  const snippets: string[] = [];
  const headings: string[] = [];
  let section = "";

  function link(raw: string, label: string, image = false) {
    const url = URL.parse(raw, base);
    if (!url || !["http:", "https:", "mailto:"].includes(url.protocol)) return label;
    const match = url.pathname.match(/^\/(posts|markdown|code)\/(.+)$/);
    if (!image && url.origin === base.origin && match) {
      const rawId =
        match[1] === "posts" ? match[2].replace(/\/$/, "") : match[2].replace(/\.md$/, "");
      try {
        if (/%2f/i.test(rawId) || !publicIds.has(decodeURIComponent(rawId))) return "";
      } catch {
        return "";
      }
    }
    return `${image ? "!" : ""}[${label}](${url.href.replaceAll("(", "%28").replaceAll(")", "%29")})`;
  }

  function render(node: MdastNode): string {
    switch (node.type) {
      case "linkReference":
      case "imageReference": {
        const raw = definitions.get(node.identifier);
        const label =
          node.type === "imageReference" ? (node.alt ?? "") : node.children.map(render).join("");
        return raw ? link(raw, label, node.type === "imageReference") : label;
      }
      case "definition":
      case "yaml":
      case "toml":
      case "mdxjsEsm":
      case "mdxFlowExpression":
      case "mdxTextExpression":
      case "html":
        return "";
      case "code": {
        const ticks = fence(node.value, 3);
        const block = `${ticks}${node.lang ?? ""}\n${node.value}\n${ticks}`;
        snippets.push(`## ${snippets.length + 1}. ${section || "示例"}\n\n${block}`);
        return block;
      }
      case "heading":
        section = node.children.map(render).join("");
        headings.push(section);
        return `${"#".repeat(node.depth)} ${section}`;
      case "link":
        return link(node.url, node.children.map(render).join(""));
      case "image":
        return link(node.url, node.alt ?? "", true);
      case "containerDirective":
      case "leafDirective":
      case "textDirective":
        return node.children.map(render).join(node.type === "containerDirective" ? "\n\n" : "");
      case "mdxJsxFlowElement":
      case "mdxJsxTextElement": {
        if (["script", "style", "TechnicalDemo"].includes(node.name ?? "")) return "";
        const attr = (key: string) => {
          const item = node.attributes.find((a) => a.type === "mdxJsxAttribute" && a.name === key);
          return typeof item?.value === "string" ? item.value : "";
        };
        if (node.name === "code" || node.name === "Kbd") {
          const value = node.children
            .map((c) => (c.type === "text" ? c.value : render(c)))
            .join("");
          const ticks = fence(value, 1);
          return ticks + value + ticks;
        }
        const content = node.children
          .map(render)
          .join(node.type === "mdxJsxFlowElement" ? "\n\n" : "");
        if (node.name === "a") return attr("href") ? link(attr("href"), content) : content;
        if (node.name === "img")
          return attr("src") ? link(attr("src"), attr("alt"), true) : attr("alt");
        if (node.name === "br") return "  \n";
        const label = attr("label") || attr("title");
        const text = label ? `**${label}**\n\n${content}` : content;
        return node.name === "Note" ? text.replace(/^/gm, "> ") : text;
      }
    }
    const position = node.position;
    if (!position) return "";
    let cursor = position.start.offset;
    let result = "";
    if ("children" in node) {
      for (const child of node.children) {
        if (!child.position) continue;
        result += source.slice(cursor, child.position.start.offset) + render(child);
        cursor = child.position.end.offset;
      }
    }
    result += source.slice(cursor, position.end.offset);
    if (node.type === "paragraph")
      paragraphs.push(result.replace(/!?\[([^\]]*)\]\([^)]+\)/g, "$1"));
    return result;
  }

  const markdown = root.children.map(render).filter(Boolean).join("\n\n");
  return { markdown, snippets, headings, paragraphs };
}

export function exportPaths(posts: Article[], format: Format, site: string) {
  const sources = publicSources(posts);
  const ids = new Set(sources.keys());
  return posts.flatMap((post) => {
    const source = sources.get(post.id);
    if (!source || post.data.draft || post.data.encrypted) return [];
    const base = new URL(source.href, site);
    const { markdown, snippets } = cleanMarkdown(
      post.body ?? "",
      !!post.filePath?.endsWith(".mdx"),
      base,
      ids,
    );
    if (format === "code" && !snippets.length) return [];
    const title = source.title + (format === "code" ? " · 代码汇总" : "");
    const body = format === "code" ? snippets.join("\n\n") : markdown;
    const text = `# ${title}\n\n[原文](${base.href}) · ${isoContentDate(source.date)}\n\n${body}\n`;
    return [{ params: { slug: post.id }, props: { text } }];
  });
}

export function contentIndex(posts: Article[], site: URL, name: string) {
  const sources = publicSources(posts);
  const lines = posts
    .filter((p) => !p.data.draft && !p.data.encrypted && sources.has(p.id))
    .toSorted((a, b) => b.data.date.getTime() - a.data.date.getTime() || a.id.localeCompare(b.id))
    .map(({ id, data }) => {
      const description = data.summary || data.description || "";
      return `- [${data.title}](${new URL(exportHref(id), site)})${description ? ": " + description : ""}`.replaceAll(
        /\s+/g,
        " ",
      );
    });
  return [
    `# ${name}`,
    "",
    "> 公开文章的 Markdown 全文，每篇均附原文链接。",
    "",
    "## 文章",
    "",
    ...lines,
    "",
  ].join("\n");
}
