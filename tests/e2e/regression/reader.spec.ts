import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

test.beforeEach(async ({ page }) => {
  await page.route("https://**", (route) => route.abort());
});

for (const width of [1440, 390]) {
  test(`@regression ${width}px 嵌套 404、友链申请和文章纠错`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const theme = width === 390 ? "dark" : "light";
    await page.addInitScript((value) => localStorage.setItem("shokax-color-scheme", value), theme);
    const fits = async () => {
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    };
    const response = await page.goto("/missing/deep/path/");
    expect(response?.status()).toBe(404);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    const nav = page.getByRole("navigation", { name: "页面未找到" });
    await expect(nav.getByRole("link", { name: "返回首页" })).toHaveAttribute("href", "/");
    const archives = nav.getByRole("link", { name: "浏览归档" });
    await expect(archives).toHaveCSS("display", "flex");
    await fits();
    await archives.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/archives/");

    await page.goto("/friends/");
    await expect(page.locator(".friend-rules-content")).toBeVisible();
    await expect(page.locator(".friend-snippet")).toBeVisible();
    const apply = page.getByRole("link", { name: /申请友链/ });
    await expect(apply).toBeVisible();
    const issue = "https://github.com/lghosth/myblog/issues/new";
    const request = new URL((await apply.getAttribute("href"))!);
    expect(request.origin + request.pathname).toBe(issue);
    expect(request.searchParams.get("body")).toContain("站点名称");
    await expect(page.locator("#sidebar .social .github")).toHaveAttribute(
      "href",
      "https://github.com/lghosth",
    );
    await expect(page.locator("#sidebar .social .rss")).toHaveAttribute("href", "/rss.xml");
    await fits();

    await page.goto(POSTS.aiWorkflow);
    const link = page.getByRole("link", { name: /文章纠错/ });
    await expect(link).toBeVisible();
    const correction = new URL((await link.getAttribute("href"))!);
    expect(correction.origin + correction.pathname).toBe(issue);
    expect(correction.searchParams.get("body")).toContain(
      await page.locator('link[rel="canonical"]').getAttribute("href"),
    );
    expect(correction.searchParams.get("title")).toContain(
      await page.locator("article.post h1").innerText(),
    );
    await expect(page.locator("article.post header")).toContainText("首发");
    await expect(page.locator("article.post time")).toHaveCount(1);
    await expect(page.locator(".article-age-warning")).toHaveAttribute(
      "data-date",
      "2026-04-24T00:00:00.000Z",
    );
    await fits();
  });
}

test.describe("窄屏侧栏", () => {
  test.use({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true });
  test("@regression 可查看 GitHub 和 RSS 入口，并轻触侧栏外部关闭", async ({ page }) => {
    await page.goto("/friends/");
    await page.getByRole("button", { name: "Toggle sidebar" }).tap();
    const sidebar = page.locator("#sidebar");
    await expect(sidebar.locator(".social .github")).toBeInViewport();
    await expect(sidebar.locator(".social .rss")).toBeInViewport();
    await page.touchscreen.tap(12, 280);
    await expect(sidebar).toBeHidden();
  });
});
