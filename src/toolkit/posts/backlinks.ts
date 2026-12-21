import { JSDOM } from "jsdom";
import type { ReadingSource } from "./reading";

// 只分析模板插入导航前的正文，复用已经渲染好的 HTML，兼容 Markdown 和 MDX。
export function buildBacklinks(
  sources: ReadonlyMap<string, ReadingSource>,
  bodies: ReadonlyMap<string, string>,
  site: string,
) {
  const links = new Map<string, ReadingSource[]>();
  for (const [id, source] of sources) {
    const html = bodies.get(id);
    if (!html || !/<a\s/i.test(html)) continue;
    const base = new URL(source.href, site);
    const targets = new Set<string>();
    for (const anchor of JSDOM.fragment(html).querySelectorAll("a[href]")) {
      if (anchor.closest("code, pre, code-block, nav")) continue;
      const url = URL.parse(anchor.getAttribute("href") ?? "", base);
      if (url?.origin !== base.origin || !url.pathname.startsWith("/posts/")) continue;
      try {
        const segments = url.pathname
          .slice("/posts/".length)
          .replace(/\/$/, "")
          .split("/")
          .map(decodeURIComponent);
        // 与 toPostHref 的逐段编码对应，不能将 %2F 当成子目录边界。
        if (segments.some((segment) => segment.includes("/"))) continue;
        const target = segments.join("/");
        if (target !== id && sources.has(target)) targets.add(target);
      } catch {
        // 忽略百分号转义不完整的链接。
      }
    }
    for (const target of targets) {
      const list = links.get(target) ?? [];
      list.push(source);
      links.set(target, list);
    }
  }
  return links;
}
