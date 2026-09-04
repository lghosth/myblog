import { defineConfig } from "@hyacine/plugin-core";
import siteUptime from "@hyacine/plugin-site-uptime";
import mouseFirework from "@hyacine/plugin-mouse-firework";
import articleAgeWarning from "@hyacine/plugin-article-age-warning";
import vercount from "@hyacine/plugin-vercount";
import analytics from "@hyacine/plugin-analytics";
import walineComments from "@hyacine/plugin-waline-comments";
import aiContent from "@hyacine/plugin-ai-content";
import visibilityTitle from "@hyacine/plugin-visibility-title";
import nyxPlayer from "@hyacine/plugin-nyx-player";
import articleStatistics from "@hyacine/plugin-article-statistics";

export default defineConfig({
  injectPoints: {
    "footer-status": {
      selector: "#footer .status",
      position: "append",
    },
    "post-header": {
      selector: "article.post header",
      position: "after",
    },
    "post-footer": {
      selector: "article.post .body",
      position: "after",
    },
  },
  plugins: [
    siteUptime({
      siteCreatedAt: "2026-04-23T00:05:01+08:00",
      prefixText: "本站已运行",
    }),
    mouseFirework({
      colors: [
        "rgba(255,182,185,.9)",
        "rgba(250,227,217,.9)",
        "rgba(187,222,214,.9)",
        "rgba(138,198,209,.9)",
      ],
      count: 30,
      radius: 16,
    }),
    articleAgeWarning({
      maxAgeDays: 180,
    }),
    vercount(),
    analytics({
      googleAnalytics: {
        measurementId: "G-K3ECVP9V7W",
      },
      umami: {
        websiteId: "",
        scriptUrl: "",
      },
    }),
    walineComments({
      serverURL: "",
      lang: "zh-CN",
    }),
    aiContent({
      enable: false,
      aiSummary: {
        enable: true,
        title: "AI 摘要",
        showModel: true,
      },
      aiRecommend: {
        enable: true,
        limit: 3,
        minSimilarity: 0.4,
      },
    }),
    visibilityTitle({
      enable: true,
      leaveTitle: "先去忙吧，我在这里等你。",
      returnTitle: "欢迎回来。",
      restoreDelay: 2500,
    }),
    nyxPlayer({
      enable: false,
      urls: [
        {
          name: "默认歌单",
          url: "https://music.163.com/m/playlist?id=12834717281&creatorId=12676493230",
        },
      ],
      preset: "shokax",
      darkModeTarget: ":root[data-theme=dark]",
      metingBaseURL: "https://meting.api.zkz098.cn/",
      metingUrlSource: "outer",
    }),
    articleStatistics(),
  ],
});
