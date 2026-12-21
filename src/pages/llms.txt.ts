import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import themeConfig from "@/theme.config";
import { contentIndex } from "@/toolkit/posts/markdown";

export const GET: APIRoute = async ({ site }) =>
  new Response(
    contentIndex(
      await getCollection("posts"),
      site ?? new URL(import.meta.env.SITE),
      themeConfig.siteName,
    ),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
