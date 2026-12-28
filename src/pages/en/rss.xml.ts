import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import type { APIRoute } from "astro";
import themeConfig from "@/theme.config";
import { createFeedItems, getFeedUpdatedDate } from "@/toolkit/feed";
import { filterPostsByLocale } from "@/toolkit/i18n/paths";

export const GET: APIRoute = async (context) => {
  const posts = filterPostsByLocale(await getCollection("posts"), "en");
  const site = context.site ?? new URL("https://blog.charolron.top/");
  const items = createFeedItems(posts, site);

  return rss({
    title: `${themeConfig.siteName} (English)`,
    description: "English edition: notes on engineering, agent runtimes, and technical writing.",
    site,
    customData: `<language>en</language><lastBuildDate>${getFeedUpdatedDate(items).toUTCString()}</lastBuildDate><atom:link href="${new URL("/en/rss.xml", site).toString()}" rel="self" type="application/rss+xml" />`,
    xmlns: {
      atom: "http://www.w3.org/2005/Atom",
    },
    items: items.map((item) => ({
      title: item.title,
      link: item.url,
      pubDate: item.published,
      description: item.description,
      categories: item.categories,
    })),
  });
};
