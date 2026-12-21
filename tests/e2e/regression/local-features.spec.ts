import { expect, test } from "@playwright/test";
import { POSTS, ROUTES } from "../support/routes";

test.beforeEach(async ({ page }) => {
  // 不把测试访问计入实际流量。
  await page.route(/https:\/\/(www\.googletagmanager\.com|events\.vercount\.one)\//, (route) =>
    route.fulfill({ contentType: "text/javascript", body: "" }),
  );
});

test("@regression 页脚计时、标题恢复与点击特效", async ({ page }) => {
  await page.goto(ROUTES.home);
  const counter = page.locator("#site-uptime");
  await expect(counter).toHaveText(/本站已运行 \d+ 天 \d+ 小时 \d+ 分 \d+ 秒/);
  const first = await counter.textContent();
  await expect(counter).not.toHaveText(first ?? "");
  const title = await page.title();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page).toHaveTitle("先去忙吧，我在这里等你。");
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page).toHaveTitle("欢迎回来。");
  await expect(page).toHaveTitle(title);
  const canvas = page.locator('body > canvas[aria-hidden="true"]');
  await page.mouse.click(10, 200);
  await expect(canvas).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.mouse.click(10, 200);
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveCount(0);
});

test("@regression 统计页的三个图表响应屏宽", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/statistics/");
  const charts = page.locator(".chart-canvas canvas");
  await expect(charts).toHaveCount(3);
  const cards = page.locator(".chart-grid .chart-card");
  const rows = () =>
    cards.evaluateAll(
      (items) => new Set(items.map((item) => item.getBoundingClientRect().top)).size,
    );
  await expect.poll(rows).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(rows).toBe(2);
  await Promise.all(
    (await charts.all()).map(async (chart) => {
      await expect(chart).toBeVisible();
      await expect
        .poll(() =>
          chart.evaluate((el) => el.clientWidth === el.closest(".chart-canvas")?.clientWidth),
        )
        .toBe(true);
    }),
  );
});

test("@regression 文章提示与可选组件默认状态", async ({ page }) => {
  await page.goto(POSTS.aiWorkflow);
  await expect(page.locator("article.post .article-age-warning")).toContainText(/发布于 \d+ 天前/);
  await expect(page.locator('#comments, [aria-label="前往评论区"]')).toHaveCount(0);
  await expect(
    page.locator("#waline,#nyx-show-btn,#nyx-play-btn,.ai-summary-card,.ai-similar-posts"),
  ).toHaveCount(0);
  await expect(page.locator('script[src*="googletagmanager.com"]')).toHaveCount(1);
  await expect(page.locator('script[src*="events.vercount.one"]')).toHaveCount(1);
});
