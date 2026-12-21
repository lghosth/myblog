import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

test("@regression 复制章节和段落链接，键盘主动分享选区", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        async writeText(value: string) {
          document.documentElement.dataset.lastCopy = value;
        },
      },
    });
  });
  await page.goto(POSTS.aiWorkflow);
  const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
  const heading = page.locator(".post-content > h2").first();
  const paragraph = page.locator(".post-content > p").first();
  const html = page.locator("html");
  await heading.getByRole("button", { name: "复制章节链接" }).press("Enter");
  const sectionId = await heading.getAttribute("id");
  await expect(html).toHaveAttribute(
    "data-last-copy",
    canonical + "#" + encodeURIComponent(sectionId ?? ""),
  );
  const copy = paragraph.getByRole("button", { name: "复制段落链接" });
  await copy.press("Enter");
  const id = await paragraph.getAttribute("id");
  expect(id).toMatch(/^p-/);
  const url = canonical + "#" + id;
  await expect(html).toHaveAttribute("data-last-copy", url);
  const text = await paragraph.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return selection?.toString().trim();
  });
  const share = page.getByRole("button", { name: "分享选中文本" });
  await expect(share).toBeVisible();
  await expect(html).toHaveAttribute("data-last-copy", url);
  await page.keyboard.press("Tab");
  await expect(share).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(html).toHaveAttribute("data-last-copy", text + "\n" + url);
  await expect(share).toBeHidden();
  await expect(copy).toBeFocused();
});

test("@regression 公开文章导航在键盘聚焦后按需预取", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { effectiveType: "4g" } });
  });
  await page.goto(POSTS.aiWorkflow);
  const link = page.locator(".post-nav a[data-prefetch-post]").first();
  await link.focus();
  const href = await link.getAttribute("href");
  await expect(page.locator('link[rel="prefetch"]')).toHaveAttribute(
    "href",
    new URL(href ?? "", page.url()).href,
  );
});
