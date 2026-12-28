import i18next, { type TFunction } from "i18next";
import themeConfig from "@/theme.config";
import { DEFAULT_LOCALE, resolveLocale, type ResolvedLocale } from "@/toolkit/i18n/resolveLocale";

// Import translation files
import zhCN from "./locales/zh-CN.json";
import zhTW from "./locales/zh-TW.json";
import ja from "./locales/ja.json";
import en from "./locales/en.json";

// Type for supported locales
export type Locale = ResolvedLocale;

// 以 en 为键名基准：所有语言文件必须与 en 的键结构兼容。
// 编译期防线——任何语言从 en 中缺失键（或结构不一）都会直接报错。
// 注意：satisfies 只校验单向（各语言 ⊆ en），反向独有键由测试
// src/i18n/locales-consistency.test.ts 兜底。
type LocaleMessages = typeof en;

// Resources type
// 服务端和测试保留全量词典，浏览器打包中英双语（以及配置的其他语种）以支持无刷新/双语页组件。
const clientResources: Record<string, { translation: LocaleMessages }> = {
  "zh-CN": { translation: zhCN },
  en: { translation: en },
};
if (import.meta.env.BLOG_LOCALE === "ja") {
  clientResources.ja = { translation: ja };
} else if (import.meta.env.BLOG_LOCALE === "zh-TW") {
  clientResources["zh-TW"] = { translation: zhTW };
}

const resources: Record<string, { translation: LocaleMessages }> =
  import.meta.env.SSR || import.meta.env.MODE === "test"
    ? ({
        "zh-CN": { translation: zhCN },
        "zh-TW": { translation: zhTW },
        ja: { translation: ja },
        en: { translation: en },
      } as const satisfies Record<ResolvedLocale, { translation: LocaleMessages }>)
    : clientResources;

// Get current locale from theme config
export const currentLocale = resolveLocale(themeConfig.locale);

/**
 * Initialize i18n with the locale from theme config
 */
export async function initI18n(locale: Locale = currentLocale) {
  if (!i18next.isInitialized) {
    await i18next.init({
      lng: locale,
      fallbackLng: DEFAULT_LOCALE,
      resources,
      interpolation: {
        escapeValue: false, // React/Astro already handles escaping
      },
    });
  } else if (i18next.language !== locale) {
    await i18next.changeLanguage(locale);
  }
  return i18next;
}

/** 按语种隔离缓存独立 i18next 实例，避免 SSG 并发渲染双语页面时全局单例串语种 */
const translatorCache = new Map<Locale, TFunction>();

export function createTranslator(locale: Locale = currentLocale): TFunction {
  const resolved = resolveLocale(locale, currentLocale);
  const cached = translatorCache.get(resolved);
  if (cached) return cached;

  const instance = i18next.createInstance();
  void instance.init({
    lng: resolved,
    fallbackLng: DEFAULT_LOCALE,
    resources,
    interpolation: {
      escapeValue: false,
    },
  });

  const bound: TFunction = instance.t.bind(instance);
  translatorCache.set(resolved, bound);
  return bound;
}

/**
 * Get translation function for the configured locale
 */
export function getT(locale: Locale = currentLocale): TFunction {
  return createTranslator(locale);
}

/**
 * Helper to get locale from theme config
 */
export function getLocaleFromConfig(config: typeof themeConfig): Locale {
  return resolveLocale(config.locale);
}

/**
 * Pre-configured translation function using theme config locale
 * Import this directly in your components for convenience:
 *
 * import { t } from "@/i18n";
 *
 * <h1>{t("nav.home")}</h1>
 */
export const t = getT(currentLocale);

export { i18next };
