import { describe, expect, it } from "vitest";
import {
  filterPostsByLocale,
  getPostLocale,
  isEnglishPostId,
  localePath,
  localizeNavLinks,
  resolveAlternateHref,
  resolveSiteLocaleFromPath,
  stripLocalePrefix,
  stripPostLocalePrefix,
  toLocalizedPostId,
} from "./paths";

describe("i18n paths toolkit", () => {
  it("resolves site locale from pathname", () => {
    expect(resolveSiteLocaleFromPath("/")).toBe("zh-CN");
    expect(resolveSiteLocaleFromPath("/posts/hello/")).toBe("zh-CN");
    expect(resolveSiteLocaleFromPath("/en")).toBe("en");
    expect(resolveSiteLocaleFromPath("/en/")).toBe("en");
    expect(resolveSiteLocaleFromPath("/en/posts/hello/")).toBe("en");
    expect(resolveSiteLocaleFromPath("/english-notes/")).toBe("zh-CN");
  });

  it("prefixes and strips locale idempotently while preserving trailing slash", () => {
    expect(localePath("/", "zh-CN")).toBe("/");
    expect(localePath("/", "en")).toBe("/en/");
    expect(localePath("/posts/agent-runtime/01-test/", "en")).toBe(
      "/en/posts/agent-runtime/01-test/",
    );
    expect(localePath("/en/posts/agent-runtime/01-test/", "en")).toBe(
      "/en/posts/agent-runtime/01-test/",
    );
    expect(localePath("/en/posts/agent-runtime/01-test/", "zh-CN")).toBe(
      "/posts/agent-runtime/01-test/",
    );
    expect(localePath("/rss.xml", "en")).toBe("/en/rss.xml");
    expect(stripLocalePrefix("/en/series/agent-runtime/")).toBe("/series/agent-runtime/");
  });

  it("identifies and filters localized post ids", () => {
    expect(isEnglishPostId("en/agent-runtime/01-intro")).toBe(true);
    expect(isEnglishPostId("agent-runtime/01-intro")).toBe(false);
    expect(getPostLocale("en/foo")).toBe("en");
    expect(getPostLocale("foo")).toBe("zh-CN");
    expect(stripPostLocalePrefix("en/agent-runtime/01-intro")).toBe("agent-runtime/01-intro");
    expect(toLocalizedPostId("agent-runtime/01-intro", "en")).toBe("en/agent-runtime/01-intro");
    expect(toLocalizedPostId("en/agent-runtime/01-intro", "zh-CN")).toBe("agent-runtime/01-intro");

    const posts = [
      { id: "agent-runtime/01-intro" },
      { id: "en/agent-runtime/01-intro" },
      { id: "hello-world" },
    ];
    expect(filterPostsByLocale(posts, "zh-CN").map((p) => p.id)).toEqual([
      "agent-runtime/01-intro",
      "hello-world",
    ]);
    expect(filterPostsByLocale(posts, "en").map((p) => p.id)).toEqual([
      "en/agent-runtime/01-intro",
    ]);
  });

  it("resolves alternate href with graceful fallback for untranslated posts and secondary pages", () => {
    const available = {
      zh: new Set(["agent-runtime/01-intro", "only-zh"]),
      en: new Set(["agent-runtime/01-intro"]),
      enSeries: new Set(["agent-runtime"]),
    };

    expect(resolveAlternateHref("/posts/agent-runtime/01-intro/", "en", available)).toBe(
      "/en/posts/agent-runtime/01-intro/",
    );
    expect(resolveAlternateHref("/en/posts/agent-runtime/01-intro/", "zh-CN", available)).toBe(
      "/posts/agent-runtime/01-intro/",
    );
    expect(resolveAlternateHref("/posts/only-zh/", "en", available)).toBe("/en/");
    expect(resolveAlternateHref("/categories/Agent/", "en", available)).toBe("/en/categories/");
    expect(resolveAlternateHref("/page/2/", "en", available)).toBe("/en/");
    expect(resolveAlternateHref("/archives/2026/12/", "en", available)).toBe("/en/archives/");
    expect(resolveAlternateHref("/series/agent-runtime/", "en", available)).toBe(
      "/en/series/agent-runtime/",
    );
    expect(resolveAlternateHref("/series/ai-coding-workflow/", "en", available)).toBe(
      "/en/series/",
    );
    expect(resolveAlternateHref("/moments/", "en", available)).toBe("/en/");
  });

  it("localizes nav links for English while keeping Chinese links untouched", () => {
    const nav = [
      { href: "/", text: "首页" },
      { href: "/about/", text: "关于" },
      {
        href: "/random/",
        text: "文章",
        dropbox: {
          enable: true,
          items: [
            { href: "/categories/", text: "分类" },
            { href: "/archives/", text: "归档" },
          ],
        },
      },
      { href: "/moments/", text: "动态" },
    ];

    expect(localizeNavLinks(nav, "zh-CN")).toEqual(nav);

    const enNav = localizeNavLinks(nav, "en");
    expect(enNav.map((i) => ({ href: i.href, text: i.text }))).toEqual([
      { href: "/en/", text: "Home" },
      { href: "/en/about/", text: "About" },
      { href: "/en/categories/", text: "Posts" },
    ]);
    expect(enNav[2]?.dropbox?.items).toEqual([
      { href: "/en/categories/", text: "Categories" },
      { href: "/en/archives/", text: "Archives" },
    ]);
  });
});
