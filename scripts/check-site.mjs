import { strict as assert } from "node:assert";
import { existsSync, globSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { JSDOM } from "jsdom";

const pages = globSync("**/index.html", { cwd: "dist" });
assert.ok(pages.includes("index.html"));
const sitemap = globSync("dist/sitemap-[0-9]*.xml")
  .map((file) => readFileSync(file, "utf8"))
  .join("");
assert.ok(sitemap);
const missing = JSDOM.fragment(readFileSync("dist/404.html", "utf8"));
assert.ok(missing.querySelector('meta[name="robots"][content*="noindex"]'));
assert.ok(missing.querySelector('[data-pagefind-ignore="all"]'));
assert.ok(!missing.querySelector("[data-pagefind-body]"));
assert.doesNotMatch(sitemap, /<loc>[^<]*\/404(?:\.html|\/)?<\/loc>/);
const images = new Set();
const markdown = new Set();
const code = new Set();
const index = readFileSync("dist/llms.txt", "utf8");
for (const page of pages) {
  const html = readFileSync("dist/" + page, "utf8");
  for (const [asset] of html.matchAll(/\/_astro\/[\w.-]+\.(?:avif|webp|woff2|css|js)\b/g)) {
    assert.ok(existsSync("dist" + asset), page + " " + asset);
  }
  const head = JSDOM.fragment(html.split("</head>")[0]);
  const one = (selector, attr) => {
    const elements = head.querySelectorAll(selector);
    assert.equal(elements.length, 1, page + " " + selector);
    const value = elements[0].getAttribute(attr);
    assert.ok(value?.trim(), page + " " + selector);
    return value;
  };
  const url = one('link[rel="canonical"]', "href");
  assert.equal(decodeURI(new URL(url).pathname), "/" + page.slice(0, -10), page);
  assert.equal(one('meta[property="og:url"]', "content"), url, page);
  assert.equal(
    one('meta[property="og:description"]', "content"),
    one('meta[name="description"]', "content"),
    page,
  );
  one('meta[property="og:title"]', "content");
  assert.ok(!html.includes("charol@example.com"), page);
  const hidden = !!head.querySelector('meta[name="robots"][content*="noindex"]');
  const postMatch = page.match(/^(?:(en)\/)?posts\/(.+)\/index\.html$/);
  if (postMatch && !hidden) {
    const [, langPrefix, restSlug] = postMatch;
    const slug = langPrefix ? `${langPrefix}/${restSlug}` : restSlug;
    const pathToMarkdown = "markdown/" + slug + ".md";
    markdown.add(pathToMarkdown);
    const tools = JSDOM.fragment(html).querySelector(".reading-exports");
    const download = tools?.querySelector("a[download]")?.getAttribute("href");
    assert.ok(download, page);
    assert.equal(decodeURIComponent(download), "/" + pathToMarkdown, page);
    assert.ok(index.includes("](" + new URL(download, url).href + ")"), page);
    const snippets = tools.querySelector('a[href^="/code/"]');
    if (snippets) {
      const file = "code/" + slug + ".md";
      assert.equal(decodeURIComponent(snippets.getAttribute("href")), "/" + file, page);
      code.add(file);
    }
    const image = new URL(one('meta[property="og:image"]', "content"));
    assert.equal(image.origin, new URL(url).origin, page);
    const path = decodeURIComponent(image.pathname).slice(1);
    assert.equal(path, "og/" + slug + ".jpg", page);
    assert.ok(!images.has(path), page);
    images.add(path);
  } else if (hidden) {
    assert.ok(!head.querySelector('meta[property="og:image"]'), page);
    assert.ok(!html.includes("github.com/lghosth/myblog/issues/new"), page);
  }
  assert.equal(decodeURI(sitemap).includes("<loc>" + decodeURI(url) + "</loc>"), !hidden, page);
}
await Promise.all(
  [...images].map(async (path) => {
    const { width, height, format } = await sharp("dist/" + path).metadata();
    assert.deepEqual([width, height, format], [1200, 630, "jpeg"], path);
  }),
);
assert.deepEqual(new Set(globSync("og/**/*.jpg", { cwd: "dist" })), images);
assert.deepEqual(new Set(globSync("markdown/**/*.md", { cwd: "dist" })), markdown);
assert.deepEqual(new Set(globSync("code/**/*.md", { cwd: "dist" })), code);
assert.equal(index.match(/^- \[/gm)?.length ?? 0, markdown.size);
console.log("已校验公开文章索引与 Markdown", markdown.size, "代码汇总", code.size);
console.log("已校验 404、页面元数据和站点地图", pages.length, "分享图", images.size);
