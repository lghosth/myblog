import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

test("@critical 文章页分享卡片可展示二维码", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const response = await page.goto(POSTS.aiWorkflow);
  expect(response?.ok()).toBeTruthy();

  const share = page.locator("astro-island:not([ssr]) .post-share");
  await expect(share).toBeVisible();
  await expect(share.getByRole("heading", { name: "分享这篇文章" })).toBeVisible();
  await expect(share.getByRole("button", { name: "复制链接" })).toBeVisible();

  await share.getByRole("button", { name: "二维码" }).click();
  await expect(share.getByRole("img", { name: /扫码打开/ })).toBeVisible();
  await expect(share.getByText("扫码打开本文")).toBeVisible();
  expect(await share.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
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

test("@critical 主动调用系统分享只传标题和公开地址，取消不复制", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", {
      value: async (data: ShareData) => {
        document.body.dataset.shared = JSON.stringify(data);
        throw new DOMException("cancel", "AbortError");
      },
    });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          document.body.dataset.copied = "yes";
        },
      },
    });
  });
  await page.goto(POSTS.aiWorkflow + "?via=test#example");
  const button = page
    .locator("astro-island:not([ssr]) .post-share")
    .getByRole("button", { name: "系统分享" });
  await expect(button).toBeVisible();
  const body = page.locator("body");
  expect(await body.getAttribute("data-shared")).toBeNull();
  await button.press("Enter");
  expect(JSON.parse((await body.getAttribute("data-shared"))!)).toEqual({
    title: await page.locator('meta[property="og:title"]').getAttribute("content"),
    url: await page.locator('link[rel="canonical"]').getAttribute("href"),
  });
  expect(await body.getAttribute("data-copied")).toBeNull();
});
