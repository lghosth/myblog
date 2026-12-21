import sharp from "sharp";
import { expect, it } from "vitest";
import { renderShareImage } from "./shareImage";

const render = (title: string) => renderShareImage(title, "A & B", new Date("2026-01-01"));

it("中文长标题、标记和连续英文可渲染为不同的分享图", async () => {
  const image = await render("中文 <示例> & '标题' " + "长标题".repeat(30) + "abc".repeat(40));
  expect(await sharp(image).metadata()).toMatchObject({ format: "jpeg", width: 1200, height: 630 });
  expect(image.equals(await render("另一篇文章"))).toBe(false);
});
