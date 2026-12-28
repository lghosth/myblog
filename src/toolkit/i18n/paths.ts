import type { NavItemType } from "@/components/navbar/NavTypes";

export const DEFAULT_SITE_LOCALE = "zh-CN" as const;
export const SITE_LOCALES = ["zh-CN", "en"] as const;

export type SiteLocale = (typeof SITE_LOCALES)[number];

/** 支持 /en/ 对等路由的顶级路径前缀 */
const LOCALIZED_TOP_SEGMENTS = new Set([
  "",
  "posts",
  "page",
  "categories",
  "tags",
  "archives",
  "series",
  "about",
]);

function normalizePathname(pathname: string): string {
  const trimmed = (pathname || "/").trim();
  if (!trimmed || trimmed === "/") return "/";
  const withLeading = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  // 保留带扩展名文件（如 /rss.xml）不加尾斜杠，其余遵循 trailingSlash: "always"
  if (/\.[a-z0-9]+$/i.test(withLeading)) {
    return withLeading;
  }
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

/** 从 URL pathname 推断当前页面站点语种 */
export function resolveSiteLocaleFromPath(pathname: string): SiteLocale {
  const normalized = normalizePathname(pathname);
  return normalized === "/en/" || normalized.startsWith("/en/") ? "en" : "zh-CN";
}

/** 剥离 pathname 的 /en 前缀，得到规范的无前缀路径 */
export function stripLocalePrefix(pathname: string): string {
  const normalized = normalizePathname(pathname);
  if (normalized === "/en/") return "/";
  if (normalized.startsWith("/en/")) {
    return normalized.slice(3) || "/";
  }
  return normalized;
}

/** 将站内路径转换为目标语种路径（幂等，保留尾斜杠） */
export function localePath(pathname: string, locale: SiteLocale): string {
  const base = stripLocalePrefix(pathname);
  if (locale === "zh-CN") {
    return base;
  }
  return base === "/" ? "/en/" : `/en${base}`;
}

/** 判断内容集合文章 ID 是否属于英文镜像目录（src/posts/en/...） */
export function isEnglishPostId(id: string): boolean {
  return /^en\//i.test((id || "").trim());
}

/** 获取文章所属站点语种 */
export function getPostLocale(id: string): SiteLocale {
  return isEnglishPostId(id) ? "en" : "zh-CN";
}

/** 剥离文章 ID 的 en/ 镜像前缀，返回中英文共享的逻辑 slug */
export function stripPostLocalePrefix(id: string): string {
  return (id || "").trim().replace(/^en\//i, "");
}

/** 根据逻辑 slug 和语种构造集合内 post.id */
export function toLocalizedPostId(logicalSlug: string, locale: SiteLocale): string {
  const clean = stripPostLocalePrefix(logicalSlug);
  return locale === "en" ? `en/${clean}` : clean;
}

/** 按语种过滤文章集合，确保中文与英文内容互不污染 */
export function filterPostsByLocale<T extends { id: string }>(
  posts: readonly T[],
  locale: SiteLocale,
): T[] {
  return posts.filter((post) => getPostLocale(post.id) === locale);
}

export interface AvailablePostSlugs {
  zh: ReadonlySet<string>;
  en: ReadonlySet<string>;
  enSeries?: ReadonlySet<string>;
}

/**
 * 计算语言切换器应跳转的目标路径：
 * - 文章详情页：优先跳转到目标语种的对等文章，若目标语种尚未翻译则回退至目标语种首页。
 * - 支持双语的列表/核心页（首页、分类、标签、归档、专题、关于）：直接切换对等路径。
 * - 暂未提供英文版的次要页（如动态、友链、统计等）：切英文时回退至 /en/，切中文时返回原路径。
 */
export function resolveAlternateHref(
  pathname: string,
  targetLocale: SiteLocale,
  availableSlugs?: AvailablePostSlugs,
): string {
  const base = stripLocalePrefix(pathname);

  // 文章详情页：/posts/<slug>/
  const postMatch = base.match(/^\/posts\/(.+)\/$/);
  if (postMatch && availableSlugs) {
    const rawSlug = decodeURIComponent(postMatch[1]);
    const logicalSlug = stripPostLocalePrefix(rawSlug);
    const targetSet = targetLocale === "en" ? availableSlugs.en : availableSlugs.zh;
    if (targetSet.has(logicalSlug)) {
      return localePath(base, targetLocale);
    }
    return localePath("/", targetLocale);
  }

  // 分类/标签详情页的分类名通常随语言不同，切换语种时跳到对应语言的索引页更稳妥
  if (/^\/(categories|tags)\/.+\/$/.test(base)) {
    const top = base.startsWith("/categories/") ? "/categories/" : "/tags/";
    return localePath(top, targetLocale);
  }

  // 分页页码与年月子归档页在不同语种下分布不同，切语言时回到对应总页更稳妥
  if (/^\/page\/\d+\/$/.test(base)) {
    return localePath("/", targetLocale);
  }
  if (/^\/archives\/.+\/$/.test(base)) {
    return localePath("/archives/", targetLocale);
  }

  // 专题详情页：若目标英文版暂无该专题文章，回退到英文专题目录
  const seriesMatch = base.match(/^\/series\/([^/]+)\/$/);
  if (seriesMatch && targetLocale === "en" && availableSlugs?.enSeries) {
    const slug = decodeURIComponent(seriesMatch[1]);
    return availableSlugs.enSeries.has(slug) ? `/en/series/${seriesMatch[1]}/` : "/en/series/";
  }

  const firstSegment = base.split("/").find(Boolean) ?? "";
  if (LOCALIZED_TOP_SEGMENTS.has(firstSegment)) {
    return localePath(base, targetLocale);
  }

  // 尚未双语化的次要页面：切英文时回退至 /en/
  return targetLocale === "en" ? "/en/" : base;
}

const ENGLISH_NAV_LABELS: Record<string, string> = {
  "/": "Home",
  "/about/": "About",
  "/random/": "Posts",
  "/categories/": "Categories",
  "/tags/": "Tags",
  "/archives/": "Archives",
  "/series/": "Series",
  "/moments/": "Moments",
  "/friends/": "Friends",
  "/statistics/": "Statistics",
};

/** 仅英文站保留已双语化或明确可用的导航项，并将链接与文案本地化 */
export function localizeNavLinks(
  navLinks: readonly NavItemType[],
  locale: SiteLocale,
): NavItemType[] {
  if (locale === "zh-CN") {
    return [...navLinks];
  }

  const transformItem = (item: NavItemType): NavItemType | null => {
    const baseHref = stripLocalePrefix(item.href);
    const label = ENGLISH_NAV_LABELS[baseHref] ?? item.text;

    if (item.dropbox?.enable) {
      const items = (item.dropbox.items ?? [])
        .map(transformItem)
        .filter((entry): entry is NavItemType => entry !== null);
      return {
        ...item,
        text: label,
        href: items[0]?.href ?? "/en/",
        dropbox: {
          ...item.dropbox,
          items,
        },
      };
    }

    const firstSegment = baseHref.split("/").find(Boolean) ?? "";
    if (!LOCALIZED_TOP_SEGMENTS.has(firstSegment)) {
      return null;
    }

    return {
      ...item,
      text: label,
      href: localePath(baseHref, "en"),
    };
  };

  return navLinks.map(transformItem).filter((entry): entry is NavItemType => entry !== null);
}
