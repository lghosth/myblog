import type { APIRoute, GetStaticPaths } from "astro";
import { getCollection } from "astro:content";
import themeConfig from "@/theme.config";
import { renderShareImage } from "@/toolkit/posts/shareImage";

export const getStaticPaths = (async () => {
  const posts = await getCollection("posts", ({ data }) => !data.draft && !data.encrypted);
  return posts.map(({ id, data }) => ({
    params: { slug: id },
    props: { title: data.title, date: data.date },
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute<{ title: string; date: Date }> = async ({ props }) => {
  const image = await renderShareImage(props.title, themeConfig.siteName, props.date);
  return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/jpeg" } });
};
