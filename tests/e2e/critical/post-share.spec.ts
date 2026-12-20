import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

test("@critical 文章页分享卡片可展示二维码", async ({ page }) => {
  const response = await page.goto(POSTS.aiWorkflow);
  expect(response?.ok()).toBeTruthy();

  const share = page.locator("astro-island:not([ssr]) .post-share");
  await expect(share).toBeVisible();
  await expect(share.getByRole("heading", { name: "分享这篇文章" })).toBeVisible();
  await expect(share.getByRole("button", { name: "复制链接" })).toBeVisible();

  await share.getByRole("button", { name: "二维码" }).click();
  await expect(share.getByRole("img", { name: /扫码打开/ })).toBeVisible();
  await expect(share.getByText("扫码打开本文")).toBeVisible();
});

test("@critical 复制文章永久链接并重复展开二维码", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copiedText = value;
        },
      },
    });
  });
  await page.goto(POSTS.aiWorkflow);
  const share = page.locator("astro-island:not([ssr]) .post-share");
  await expect(share).toBeVisible();
  const link = await share.getByRole("link").getAttribute("href");
  expect(link).toContain(POSTS.aiWorkflow);
  await share.getByRole("button", { name: "复制链接" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied-text", link!);
  await expect(share.getByRole("button", { name: "已复制" })).toBeVisible();
  const button = share.getByRole("button", { name: /二维码/ });
  await button.click();
  const image = share.getByRole("img", { name: /扫码打开/ });
  await expect(image).toHaveAttribute("src", /^data:image\/png;base64,/);
  await button.click();
  await expect(image).toHaveCount(0);
  await button.click();
  await expect(image).toBeVisible();
  await expect(share.getByRole("button", { name: "复制链接" })).toBeVisible();
});
