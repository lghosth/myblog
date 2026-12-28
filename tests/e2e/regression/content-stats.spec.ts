import { expect, test, type Locator } from "@playwright/test";
import { POSTS, ROUTES } from "../support/routes";
import { openSearchDialog } from "../support/search";

async function readArticleStats(meta: Locator) {
  const fields = await meta.locator(":scope > span").allTextContents();
  // 分别读取字数和时长，避免将发布日期的“日”与后面的“字数统计”拼在一起。
  return fields.slice(1, 3).map((field) => Number(field.replaceAll(/\D/g, "")));
}

test("侧栏和统计页的公开文章、分类、标签数量一致 @regression", async ({ page }) => {
  await page.goto("/statistics/");
  const sidebar = page.locator("#sidebar nav.state a span:first-child");
  const stats = page.locator(".statistics-kpi-value");
  await expect(sidebar).toHaveCount(3);
  const values = (await stats.allTextContents()).slice(0, 3);
  await expect(sidebar).toHaveText(values);
});

test("同一篇文章的日期、字数和阅读时长在首页与详情一致 @regression", async ({ page }) => {
  await page.goto(ROUTES.home);
  const card = page.locator(".segment-item").first();
  const iso = await card.locator("time").getAttribute("datetime");
  const date = new Date(iso!);
  const day = date.toISOString().slice(0, 10);
  await expect(card.locator("time")).toHaveText(
    date.toLocaleDateString("zh-CN", {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }),
  );
  const [words, minutes] = await readArticleStats(card.locator(".post-meta"));
  expect(words).toBeGreaterThan(0);
  expect(minutes).toBe(Math.ceil(words / 300));
  const url = await card.locator("h3 a").getAttribute("href");
  await page.goto(url!);
  await expect(page.locator("#brand time")).toHaveText(day);
  await expect(page.locator('article.post header time[itemprop~="datePublished"]')).toHaveText(
    day.replaceAll("-", "/"),
  );
  expect(await readArticleStats(page.locator("#brand .meta"))).toEqual([words, minutes]);
  expect(await readArticleStats(page.locator("article.post header .meta"))).toEqual([
    words,
    minutes,
  ]);
});

test("搜索面板首次打开时才加载搜索资源 @regression", async ({ page }) => {
  await page.goto(ROUTES.home);
  await expect(page.locator("astro-island:not([ssr]) .search-shell")).toBeAttached();
  await expect(page.locator("pagefind-input input")).toHaveCount(0);
  const dialog = await openSearchDialog(page);
  await expect(dialog.locator("pagefind-input input")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue("--pf-input-height").trim(),
      ),
    )
    .not.toBe("");
});

test("@regression 手机端宽表格可独立滚动，正文不会横向溢出", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(POSTS.aiWorkflow);
  const tableContainer = page.locator(".post-content .table-container").first();
  await expect(tableContainer).toBeVisible();
  await expect(tableContainer.locator("table")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  expect(
    await tableContainer.evaluate((el) => {
      el.scrollLeft = 30;
      return el.scrollLeft > 0;
    }),
  ).toBe(true);
});
