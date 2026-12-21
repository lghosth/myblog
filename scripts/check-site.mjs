import { strict as assert } from "node:assert";
import { existsSync, globSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const pages = globSync("**/index.html", { cwd: "dist" });
assert.ok(pages.includes("index.html"));
const sitemap = globSync("dist/sitemap-[0-9]*.xml")
  .map((file) => readFileSync(file, "utf8"))
  .join("");
assert.ok(sitemap);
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
  assert.equal(decodeURI(sitemap).includes("<loc>" + decodeURI(url) + "</loc>"), !hidden, page);
}
console.log("已校验页面元数据和站点地图", pages.length);
