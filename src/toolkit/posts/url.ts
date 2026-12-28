import {
  getPostLocale,
  localePath,
  stripPostLocalePrefix,
  type SiteLocale,
} from "@/toolkit/i18n/paths";

function trimSlashes(input: string): string {
  return input.replace(/^\/+/g, "").replace(/\/+$/g, "");
}

function removeMarkdownExtension(input: string): string {
  return input.replace(/\.mdx?$/i, "");
}

function encodePathSegments(input: string): string {
  return input
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function toTagSlug(name: string): string {
  const normalized = (name || "").trim().toLowerCase();

  if (!normalized) {
    return "";
  }

  return normalized
    .replaceAll(/[\\/]+/g, "-")
    .replaceAll(/\s+/g, "-")
    .replaceAll(/-+/g, "-")
    .replaceAll(/^-|-$/g, "");
}

export function toTagHref(name: string, locale: SiteLocale = "zh-CN"): string {
  const slug = toTagSlug(name);
  const path = slug ? `/tags/${encodeURIComponent(slug)}/` : "/tags/";
  return localePath(path, locale);
}

export function toCategoryHref(name: string, locale: SiteLocale = "zh-CN"): string {
  const normalized = (name || "").trim();
  const path = normalized ? `/categories/${encodeURIComponent(normalized)}/` : "/categories/";
  return localePath(path, locale);
}

export function toPostHref(idOrSlug: string, locale?: SiteLocale): string {
  const raw = trimSlashes(removeMarkdownExtension((idOrSlug || "").trim()));
  const resolvedLocale = locale ?? getPostLocale(raw);
  const normalized = stripPostLocalePrefix(raw);

  if (!normalized) {
    return localePath("/posts/", resolvedLocale);
  }

  return localePath(`/posts/${encodePathSegments(normalized)}/`, resolvedLocale);
}

export function toShareImageHref(id: string): string {
  return `/og/${encodePathSegments(id)}.jpg`;
}
