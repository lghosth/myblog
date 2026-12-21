import { resolve } from "node:path";
import sharp from "sharp";
import { isoContentDate } from "./contentDate";

// 使用仓库里的字体和封面，构建机器无需预装中文字体。
const fontfile = resolve("src/assets/fonts/LXGWWenKai-Regular.ttf");
const cover = resolve("src/assets/images/cover-3.avif");
const overlay = Buffer.from(`<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
  <linearGradient id="shade" x2="100%" y2="20%">
    <stop stop-color="#0e2135" stop-opacity=".94"/>
    <stop offset=".64" stop-color="#13243b" stop-opacity=".76"/>
    <stop offset="1" stop-color="#112139" stop-opacity=".15"/>
  </linearGradient>
  <rect width="1200" height="630" fill="url(#shade)"/>
  <path fill="#ffd1b1" d="M96 64 Q99 85 120 88 Q99 91 96 112 Q93 91 72 88 Q93 85 96 64"/>
  <path stroke="#ffd1b1" stroke-width="4" d="M78 540h64"/>
</svg>`);

async function label(value: string, size: number, color: string, wrapWidth = 970) {
  // Sharp 的 text 输入会解析 Pango 标记。
  const escaped = value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return sharp({
    text: {
      text: `<span foreground="${color}">${escaped}</span>`,
      font: `LXGW WenKai ${size}`,
      fontfile,
      rgba: true,
      width: wrapWidth,
      wrap: "word-char",
    },
  })
    .resize({ width: 970, height: 310, fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });
}

export async function renderShareImage(title: string, site: string, date: Date) {
  // 主副标题优先在冒号处换行，允许稍长的一行等比缩小，避免末字单独成行。
  const heading = title.replace(/：(?=.{6,})/u, "：\n");
  const headline = await label(heading, 68, "#ffffff", heading.includes("\n") ? 1480 : 760);
  const brand = await label(site, 36, "#ffede0");
  const published = await label(isoContentDate(date), 32, "#ffede0");
  return sharp(cover)
    .resize(1200, 630)
    .composite([
      { input: overlay },
      { input: brand.data, left: 134, top: 88 - Math.round(brand.info.height / 2) },
      { input: headline.data, left: 76, top: 310 - Math.round(headline.info.height / 2) },
      { input: published.data, left: 164, top: 540 - Math.round(published.info.height / 2) },
    ])
    .jpeg({ quality: 90 })
    .toBuffer();
}
