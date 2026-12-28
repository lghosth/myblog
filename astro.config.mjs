import { globSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import solid from "@astrojs/solid-js";
import { defineConfig } from "astro/config";
import { satteri } from "@astrojs/markdown-satteri";
import sitemap from "@astrojs/sitemap";
import esToolkitPlugin from "vite-plugin-es-toolkit";
import { transformerColorizedBrackets } from "@shikijs/colorized-brackets";
import {
  transformerMetaHighlight,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
} from "@shikijs/transformers";

import UnoCSS from "@unocss/astro";

import mdx from "@astrojs/mdx";

import spoiler from "./src/satteri-plugins/spoiler.ts";
import noteDirective from "./src/satteri-plugins/note-directive.ts";
import spanDirective from "./src/satteri-plugins/span-directive.ts";
import satteriBreaks from "./src/satteri-plugins/breaks.ts";
import satteriIns from "./src/satteri-plugins/ins.ts";
import satteriKatex from "./src/satteri-plugins/katex.ts";
import satteriAutolinkHeadings from "./src/satteri-plugins/autolink-headings.ts";
import satteriAutoImport from "./src/satteri-plugins/auto-import.ts";
import satteriEmoji from "./src/satteri-plugins/emoji.ts";
import satteriRubyDirective from "./src/satteri-plugins/ruby-directive.ts";
import codeGroup from "./src/satteri-plugins/code-group.ts";

const mdxAutoImports = [
  "@/components/mdx/Spoiler.astro",
  "@/components/mdx/Note.astro",
  "@/components/mdx/Label.astro",
  "@/components/mdx/Underline.astro",
  "@/components/mdx/Strike.astro",
  "@/components/mdx/Highlight.astro",
  "@/components/mdx/Text.astro",
  "@/components/mdx/Kbd.astro",
  "@/components/mdx/Sup.astro",
  "@/components/mdx/Sub.astro",
  "@/components/mdx/Collapse.astro",
  "@/components/mdx/QuizGroup.astro",
  "@/components/mdx/Quiz.astro",
  "@/components/mdx/QuizOptions.astro",
  "@/components/mdx/QuizOption.astro",
  "@/components/mdx/QuizAnswer.astro",
  "@/components/mdx/QuizGap.astro",
  "@/components/mdx/QuizMistake.astro",
  "@/components/mdx/Tabs.astro",
  "@/components/mdx/Tab.astro",
];

import Font from "vite-plugin-font";

import { installProcessWarningFilter } from "./src/toolkit/suppressWatcherWarning";
import themeConfig from "./src/theme.config.ts";
import { resolveLocale } from "./src/toolkit/i18n/resolveLocale.ts";

// 只清理预设封面原图。响应式派生文件、用户图片和 public 资源均不参与删除。
const noIndexPages = new Set();
const inspectStaticOutput = {
  name: "blog-static-output",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const root = fileURLToPath(dir);
      const assets = join(root, "_astro");
      const unused = new Set(
        readdirSync(assets).filter((file) => /^cover-[1-6]\.[\w-]{8}\.avif$/.test(file)),
      );
      noIndexPages.clear();
      for (const file of globSync("**/*.{html,js,css,json,xml,svg}", { cwd: root })) {
        const html = file.endsWith(".html");
        if (!html && !unused.size) continue;
        const text = readFileSync(join(root, file), "utf8");
        for (const name of unused) if (text.includes(name)) unused.delete(name);
        if (html && /<meta name="robots" content="noindex/.test(text)) {
          noIndexPages.add("/" + file.replaceAll("\\", "/").replace(/index\.html$/, ""));
        }
      }
      for (const name of unused) unlinkSync(join(assets, name));
    },
  },
};

const draftFiles = globSync("src/{posts,moments}/**/*.{md,mdx}").filter((file) => {
  const header = readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  return header && /^draft:\s*true\s*(?:#.*)?$/m.test(header[1]);
});

if (themeConfig.diagnostics?.suppressFsWatcherMaxListenersWarning !== false) {
  installProcessWarningFilter();
}

// https://astro.build/config
export default defineConfig({
  site: "https://blog.charolron.top/",
  trailingSlash: "always",
  i18n: {
    defaultLocale: "zh-CN",
    locales: ["zh-CN", "en"],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  build: {
    format: "directory",
  },

  // 仅预取经过公开性筛选的文章，见 toolkit/posts/prefetch.ts。
  prefetch: false,

  integrations: [
    UnoCSS({
      injectReset: true,
    }),
    solid(),
    inspectStaticOutput,
    sitemap({
      filter: (url) => !noIndexPages.has(decodeURI(new URL(url).pathname)),
    }),
    mdx(),
    // NOTE: @playform/inline 已移除（2.0 CSS 管线调查定论）：
    // 1) 每页整包内联约 72.5KB uno/全局 CSS（64 页 ≈ 4.6MB 冗余进 HTML），
    //    内联块晚于共享外链加载 → 工具类覆盖手写媒体规则（宽屏汉堡不隐藏根因）
    // 2) 内联重构丢弃 media 块内与同选择器合并的 display 声明（#sidebar.on 丢失，
    //    移动端菜单不显示根因；剥离实验证实 #sidebar.on 完整保留）
    // 产物改为共享 _astro css 外链（浏览器缓存全站复用）。
  ],

  vite: {
    define: {
      "import.meta.env.BLOG_LOCALE": JSON.stringify(resolveLocale(themeConfig.locale)),
    },
    ssr: {
      // AstroContainer 场景：阻止 astro/container 与 @astrojs/mdx 被打入 client bundle。
      // 否则构建期会求值 CLIENT_ENTRY（require.resolve('vite/dist/client/client.mjs')），
      // 在 pnpm 严格隔离布局下解析失败 → "cannot test case insensitive FS, CLIENT_ENTRY ..."
      // （bun 扁平 node_modules 下可解析，故 bun 时代 CI 正常）
      external: [
        "astro/container",
        "@astrojs/mdx",
        // css-tree（@unocss/transformer-directives 链）：其 lib/data-patch.js 用
        // createRequire(import.meta.url)("../data/patch.json") 动态加载相对 JSON，
        // 打包进 prerender chunk 后相对路径失效（Cannot find module '../data/patch.json'）；
        // external 后回落包内路径解析（css-tree 已 root hoist 保证可见）
        "css-tree",
        // svgo（astro 图片/HTML 优化链）：plugins 内 createRequire(import.meta.url)("../package.json")
        // 读取自身版本；打包后相对路径失效
        "svgo",
        "csso",
        // jiti：lib/jiti.mjs 动态 require "../dist/babel.cjs"
        "jiti",
      ],
    },
    resolve: {
      alias: {
        "@": new URL("./src", import.meta.url).toString(),
      },
    },
    plugins: [
      {
        name: "katex-woff2",
        enforce: "pre",
        // 站点支持的浏览器均支持 WOFF2。只在存在 WOFF2 时省去同一字体的旧格式副本。
        transform(code, id) {
          if (!/[/\\]katex[/\\]dist[/\\]katex-swap\.min\.css(?:\?|$)/.test(id)) return null;
          return code.replace(
            /(src:url\([^)]+\.woff2\) format\("woff2"\)),url\([^)]+\.woff\) format\("woff"\),url\([^)]+\.ttf\) format\("truetype"\)/g,
            "$1",
          );
        },
      },
      Font.vite({
        // 只收集正文、当前语言和界面文案，避免为测试、类型声明及其他语言下载字形。
        scanFiles: [
          "src/**/*.{astro,tsx,jsx,md,mdx}",
          "src/components/**/*.ts",
          "src/theme.config.ts",
          `src/i18n/locales/${resolveLocale(themeConfig.locale)}.json`,
          "src/i18n/locales/en.json",
        ],
        ignore: ["**/*.test.*", "**/*.d.ts", ...draftFiles],
        // 默认按较小的分片拆分，导致中文首页并发请求大量字体文件。
        subsetChunkSize: 1200,
        chunkSize: 256 * 1024,
        css: {
          fontDisplay: "swap",
        },
      }),
      esToolkitPlugin(),
    ],
  },
  markdown: {
    shikiConfig: {
      themes: {
        light: "github-light",
        dark: "github-dark",
      },
      transformers: [
        transformerNotationDiff(),
        transformerNotationHighlight(),
        transformerNotationFocus(),
        transformerNotationErrorLevel(),
        transformerMetaHighlight(),
        transformerColorizedBrackets(),
      ],
    },
    processor: satteri({
      features: {
        gfm: true,
        math: true,
        directive: true,
        headingAttributes: true,
      },
      mdastPlugins: [
        satteriAutoImport(mdxAutoImports),
        satteriBreaks(),
        satteriIns(),
        satteriKatex(),
        satteriEmoji(),
        satteriRubyDirective(),
        noteDirective(),
        spanDirective(),
        codeGroup(),
        [spoiler, { title: "..." }],
      ],
      hastPlugins: [satteriAutolinkHeadings()],
    }),
  },
});
