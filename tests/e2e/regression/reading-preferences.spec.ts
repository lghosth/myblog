import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

test.beforeEach(async ({ page }) => {
  await page.route("https://**", (route) => route.abort());
});

test("@regression 阅读设置可用键盘操作，持久化并重置为三栏", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(POSTS.aiWorkflow);
  const tools = page.getByRole("region", { name: "阅读工具" });
  const settings = tools.getByRole("button", { name: "阅读设置" });
  const focus = tools.getByRole("button", { name: "专注模式" });
  const left = page.locator(".layout-sidebar-column #sidebar > .inner");
  const right = page.locator(".layout-extra-column");
  const content = page.locator(".post-content");

  await expect(left).toBeVisible();
  await expect(right).toBeVisible();
  await settings.press("Enter");
  await expect(settings).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(focus).toBeFocused();
  await page.keyboard.press("Space");
  await expect(left).toBeHidden();
  await expect(right).toBeHidden();
  await tools.getByLabel("字号").selectOption("1.25rem");
  await tools.getByLabel("行距").selectOption("1.6");
  await tools.getByLabel("阅读宽度").selectOption("34rem");
  await tools.getByLabel("阅读宽度").press("Escape");
  await expect(settings).toBeFocused();
  await expect(settings).toHaveAttribute("aria-expanded", "false");

  await page.reload();
  await expect(focus).toHaveAttribute("aria-pressed", "true");
  await expect(content).toHaveCSS("font-size", "20px");
  await expect(content).toHaveCSS("line-height", "32px");
  await expect(content).toHaveCSS("width", "544px");
  expect(await content.evaluate((el) => el.scrollWidth)).toBe(544);
  await settings.click();
  await tools.getByLabel("记住本文进度").check();
  await tools.getByRole("button", { name: "重置" }).click();
  await expect(tools.getByLabel("记住本文进度")).not.toBeChecked();
  await expect(left).toBeVisible();
  await expect(right).toBeVisible();
  await expect(content).toHaveCSS("font-size", "16px");
  await expect(content).toHaveCSS("max-width", "none");
  await page.reload();
  await expect(focus).toHaveAttribute("aria-pressed", "false");
});

test("@regression 续读按文章授权，锚点优先，关闭后删除本地记录", async ({ page }) => {
  await page.goto(POSTS.aiWorkflow);
  const tools = page.getByRole("region", { name: "阅读工具" });
  const settings = tools.getByRole("button", { name: "阅读设置" });
  const remember = tools.getByLabel("记住本文进度");
  const resume = tools.getByRole("button", { name: /继续阅读/ });
  const content = page.locator(".post-content");
  const halfway = () =>
    content.evaluate((el) => {
      const { top, height } = el.getBoundingClientRect();
      window.scrollBy(0, top + (height - innerHeight) / 2);
    });
  const progress = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith("shokax-reader-v1:progress:"))
        .map((key) => Number(localStorage.getItem(key))),
    );

  await settings.click();
  await expect(remember).not.toBeChecked();
  await halfway();
  await page.goto(POSTS.aiWorkflow);
  expect(await progress()).toEqual([]);
  await settings.click();
  await remember.check();
  await settings.click();
  await halfway();
  await expect.poll(async () => (await progress())[0]).toBeCloseTo(0.5, 1);

  const heading = content.locator("h2[id]").first();
  const id = await heading.getAttribute("id");
  await page.goto("/posts/ai-coding-workflow-pi-herdr/");
  await settings.click();
  await expect(remember).not.toBeChecked();
  await expect(resume).toBeHidden();

  await page.goto(POSTS.aiWorkflow + "#" + encodeURIComponent(id!));
  await expect(heading).toBeInViewport();
  await expect(resume).toBeHidden();
  await page.goto("/");
  await page.goto(POSTS.aiWorkflow);
  await expect(resume).toHaveText(/5[01]%|49%/);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await resume.press("Enter");
  await expect(content).toBeFocused();
  await expect
    .poll(() =>
      content.evaluate((el) => {
        const { top, height } = el.getBoundingClientRect();
        return -top / (height - innerHeight);
      }),
    )
    .toBeCloseTo(0.5, 1);
  await settings.click();
  await remember.uncheck();
  expect(await progress()).toEqual([]);
});

test("@regression 窄屏禁用本地存储仍可调排版和打开导航", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("QuotaExceededError");
    };
  });
  await page.goto(POSTS.aiWorkflow);
  const tools = page.getByRole("region", { name: "阅读工具" });
  await tools.getByRole("button", { name: "阅读设置" }).click();
  await tools.getByRole("button", { name: "专注模式" }).click();
  await tools.getByLabel("字号").selectOption("1.5rem");
  await expect(page.locator(".post-content")).toHaveCSS("font-size", "24px");
  await tools.getByLabel("记住本文进度").click();
  expect(await page.locator("body > canvas").count()).toBe(0);
  await expect(tools.getByLabel("记住本文进度")).not.toBeChecked();
  await expect(tools.getByRole("status")).toContainText("仅在当前页面生效");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.locator("#sidebar")).toBeVisible();
});
