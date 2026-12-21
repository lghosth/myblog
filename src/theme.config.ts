// cannot use path alias here because unocss can not resolve it
import { defineConfig } from "./toolkit/themeConfig";

export default defineConfig({
  siteName: "Charol's Blog",
  locale: "zh-CN",

  siteUptime: {
    siteCreatedAt: "2026-04-23T00:05:01+08:00",
    prefixText: "本站已运行",
  },
  mouseFirework: {
    colors: [
      "rgba(255,182,185,.9)",
      "rgba(250,227,217,.9)",
      "rgba(187,222,214,.9)",
      "rgba(138,198,209,.9)",
    ],
    count: 30,
    radius: 16,
  },
  articleAgeWarning: {
    maxAgeDays: 180,
  },
  vercount: true,
  analytics: {
    googleAnalytics: {
      measurementId: "G-K3ECVP9V7W",
    },
    umami: {
      websiteId: "",
      scriptUrl: "",
    },
  },
  walineComments: {
    serverURL: "",
    lang: "zh-CN",
  },
  aiContent: {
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
  },
  visibilityTitle: {
    enable: true,
    leaveTitle: "先去忙吧，我在这里等你。",
    returnTitle: "欢迎回来。",
    restoreDelay: 2500,
  },
  nyxPlayer: {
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
  },

  brand: {
    title: "Charol's Blog",
    subtitle: "记录开发、写作与日常思考",
    logo: "✦",
  },

  nav: [
    {
      href: "/",
      text: "首页",
      icon: "i-ri-home-line",
    },
    {
      href: "/about/",
      text: "关于",
      icon: "i-ri-user-3-line",
    },
    {
      href: "/random/",
      text: "文章",
      icon: "i-ri-quill-pen-fill",
      dropbox: {
        enable: true,
        items: [
          {
            href: "/categories/",
            text: "分类",
            icon: "i-ri-book-shelf-fill",
          },
          {
            href: "/tags/",
            text: "标签",
            icon: "i-ri-price-tag-3-fill",
          },
          {
            href: "/archives/",
            text: "归档",
            icon: "i-ri-archive-line",
          },
        ],
      },
    },
    {
      href: "/series/",
      text: "专题",
      icon: "i-ri-book-open-line",
    },
    {
      href: "/moments/",
      text: "动态",
      icon: "i-ri-chat-quote-line",
    },
    {
      href: "/statistics/",
      text: "统计",
      icon: "i-ri-bar-chart-box-line",
    },
    {
      href: "/friends/",
      text: "友链",
      icon: "i-ri-link",
    },
  ],

  cover: {
    enable: true,
    preload: true,
    fixedCover: {
      enable: true,
      url: "cover-3",
    },
    nextGradientCover: false,
  },

  sidebar: {
    author: "Charol",
    description: "这里记录AI使用、工作流分享和一些折腾过程。",
    social: {
      github: {
        url: "https://github.com/lghosth",
        icon: "i-ri-github-fill",
      },
      rss: {
        url: "/rss.xml",
        icon: "i-ri-rss-line",
        color: "var(--color-orange)",
      },
    },
  },

  home: {
    selectedCategories: [],
    pageSize: 5,
    title: {
      behavior: "custom",
      customTitle: "Charol的博客",
    },
  },

  layout: {
    mode: "three-column",
    rightSidebar: {
      announcement: true,
      search: true,
      calendar: true,
      recentMoments: true,
      randomPosts: true,
      tagCloud: true,
    },
  },

  footer: {
    since: 2026,
    icon: {
      name: "sakura rotate",
      color: "var(--color-pink)",
    },
    count: false,
    powered: true,
    icp: {
      enable: false,
    },
  },

  tagCloud: {
    startColor: "var(--grey-6)",
    endColor: "var(--color-blue)",
  },

  widgets: {
    randomPosts: false,
    recentComments: false,
  },

  friends: {
    title: "友链",
    description: "这里会放一些常读、常用或互相交换的站点。",
    links: [
      {
        url: "https://blog.rimuru.work/",
        title: "Rimuru's Blog",
        desc: "分享 DevOps、AI 工具、Linux 运维及游戏攻略。",
        author: "Rimuru",
        avatar: "/avatar/friend-avatart-rimuru.png",
      },
    ],
  },

  copyright: {
    license: "CC-BY-NC-SA-4.0",
    show: true,
  },

  postShare: {
    enable: true,
    copyTitle: false,
    qrCode: true,
  },
});
