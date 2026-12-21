import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import { exportPaths } from "@/toolkit/posts/markdown";

export const getStaticPaths = (async () =>
  exportPaths(
    await getCollection("posts"),
    "markdown",
    import.meta.env.SITE,
  )) satisfies GetStaticPaths;

export const GET: APIRoute<{ text: string }> = ({ props }) =>
  new Response(props.text, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
