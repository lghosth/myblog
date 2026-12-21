import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";
import { openSearchDialog } from "../support/search";

test("@regression 禁用脚本时加载动画不遮挡正文", async ({ browser }) => {
  const page = await browser.newPage({ javaScriptEnabled: false, reducedMotion: "no-preference" });
  try {
    await page.goto("/");
    await expect(page.locator("#loading")).toBeHidden();
    await expect(page.locator(".segment-item h3 a").first()).toBeVisible();
  } finally {
    await page.close();
  }
});

test("@regression 加载结束后停止动画", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.locator("#loading")).toBeHidden();
  expect(
    await page.locator("#loading").evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test("@regression 搜索脚本下载失败后仍可浏览归档", async ({ page }) => {
  await page.route("**/component-ui.*.js", (route) => route.abort());
  await page.goto("/");
  const dialog = await openSearchDialog(page);
  await expect(dialog.getByRole("alert")).toContainText("搜索加载失败");
  await dialog.locator('a[href="/archives/"]').click();
  await expect(page).toHaveURL("/archives/");
});

test("@regression 文章过期提示按访问时间刷新", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2035-01-01T12:00:00Z"));
  await page.goto(POSTS.aiWorkflow);
  const warning = page.locator(".article-age-warning");
  const date = await warning.getAttribute("data-date");
  const days = Math.floor((Date.parse("2035-01-01T12:00:00Z") - Date.parse(date!)) / 86400000);
  await expect(warning).toContainText("发布于 " + days + " 天前");
});

test("@critical 动态侧栏与正文使用同一分页地址", async ({ page }) => {
  await page.goto("/moments/");
  await Promise.all(
    ["#quick", ".pagination"].map(async (selector) => {
      await expect(page.locator(selector + ' a[rel="next"]')).toHaveAttribute(
        "href",
        "/moments/2/",
      );
    }),
  );
  await page.goto("/moments/2/");
  await expect(page.locator('#quick a[rel="prev"]')).toHaveAttribute("href", "/moments/");
  await expect(page.locator('#quick a[rel="next"]')).toHaveAttribute("href", "/moments/3/");
});

test("@critical 加密文章摘要、订阅与站点地图不泄露正文", async ({ request }) => {
  const html = await (await request.get(POSTS.encryptedTest)).text();
  expect(html).toContain('name="robots" content="noindex');
  expect(html).toContain('name="description" content="这是一篇加密文章，无法显示摘要"');
  expect(html).not.toContain("这是一篇加密文章的测试内容");
  await Promise.all(
    ["/rss.xml", "/atom.xml", "/sitemap-0.xml"].map(async (uri) => {
      const response = await request.get(uri);
      expect(response.ok()).toBeTruthy();
      const xml = await response.text();
      expect(xml).not.toContain(POSTS.encryptedTest);
      expect(xml).not.toContain("/random/");
    }),
  );
});

test("@regression 友链代码块和动态图片按页面注册", async ({ page }) => {
  await page.goto("/friends/");
  await expect(page.locator("code-block:defined")).toBeVisible();
  await page.goto("/moments/2/");
  const zoom = page.locator("image-zoom:defined").first();
  await zoom.locator("img.moment-image").click();
  await expect(zoom.locator("dialog")).toBeVisible();
});
