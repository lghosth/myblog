import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

const second = "/posts/ai-coding-workflow-pi-herdr/";
const third = "/posts/ai-coding-workflow-long-horizon-acp/";
const topic = "/series/ai-coding-workflow/";

test("@regression 专题按阅读顺序串联三篇文章，保留全站翻篇并列出真实引用", async ({ page }) => {
  await page.goto("/");
  const entry = page.locator('#nav a[href="/series/"]');
  await entry.focus();
  await entry.press("Enter");
  await expect(page).toHaveURL("/series/");
  await page.locator(`#main .reading-card[href="${topic}"]`).click();
  await expect(page).toHaveURL(topic);
  const chapters = page.getByRole("list", { name: "系列文章" });
  await expect(chapters.locator("time")).toHaveText(["2026-04-24", "2026-09-04", "2026-12-04"]);
  await chapters.getByRole("link").first().click();
  await expect(page).toHaveURL(POSTS.aiWorkflow);
  const nav = page.getByRole("navigation", { name: "系列导航" });
  const sources = page.getByRole("region", { name: "引用本文的文章" }).getByRole("link");
  await expect(nav).toContainText("第 1 篇 / 共 3 篇");
  await expect(nav).not.toContainText("系列上一篇");
  await expect(sources).toHaveCount(2);
  await expect(
    sources.evaluateAll((links) => links.map((a) => a.getAttribute("href")).sort()),
  ).resolves.toEqual([third, second].sort());
  await nav.getByText("系列下一篇").click();
  await expect(page).toHaveURL(second);
  await expect(nav).toContainText("第 2 篇 / 共 3 篇");
  await expect(nav.locator('a[href="' + POSTS.aiWorkflow + '"]')).toContainText("系列上一篇");
  await expect(nav.locator('a[href="' + third + '"]')).toContainText("系列下一篇");
  await expect(page.locator(".post-content")).not.toContainText("系列上一篇");
  await expect(page.locator(".post-nav a").first()).toBeVisible();
  await expect(sources).toHaveCount(2);
  await expect(
    sources.evaluateAll((links) => links.map((a) => a.getAttribute("href")).sort()),
  ).resolves.toEqual([third, "/posts/who-owns-the-automation-layer/"].sort());
  await nav.getByText("系列下一篇").click();
  await expect(page).toHaveURL(third);
  await expect(nav).toContainText("第 3 篇 / 共 3 篇");
  await expect(nav).not.toContainText("系列下一篇");
  await expect(nav.locator('a[href="' + second + '"]')).toContainText("系列上一篇");
  await nav.getByText(/系列目录/).click();
  await expect(page).toHaveURL(topic);
  await page.goto("/posts/who-owns-the-automation-layer/");
  await expect(nav).toHaveCount(0);
  await expect(sources).toHaveCount(0);
});

test("@regression 动态与 TIL 分开展示，笔记和工具可追溯到公开文章", async ({ page }) => {
  await page.goto("/moments/");
  await expect(page.locator(".moment-card").first()).toContainText("站点初始配置基本完成");
  await page.getByText("阅读 TIL 短笔记").click();
  await expect(page).toHaveURL("/til/");
  const note = page.locator(".moment-card");
  await expect(note).toHaveCount(1);
  await expect(note).toContainText("tmux rename-window");
  await expect(note.locator("time")).toHaveText("原文发布于 2026-04-24");
  await expect(note.getByRole("link")).toHaveAttribute("href", POSTS.aiWorkflow);
  const sections = page.getByRole("navigation", { name: "专题与工具" });
  await sections.getByText("项目").click();
  await Promise.all(
    ["dotfiles", "tmux-ai-cli-status"].map((repo) =>
      expect(page.locator(".reading-card h2").getByText(repo)).toHaveAttribute(
        "href",
        "https://github.com/lghosth/" + repo,
      ),
    ),
  );
  await sections.getByText("Uses 工具").click();
  await expect(page.locator(".reading-card h2")).toHaveText(["tmux", "pi", "herdr"]);
  await expect(
    page
      .locator(".reading-card .reading-source")
      .evaluateAll((links) => links.map((a) => a.getAttribute("href"))),
  ).resolves.toEqual([POSTS.aiWorkflow, second, second]);
});

test("@regression 暗色窄屏可从侧栏进入专题，各栏目不横向溢出", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.locator("#nav .menu-title a").evaluate((link) => link.getClientRects().length),
  ).toBe(1);
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await page.locator('#sidebar a[href="/series/"]').click();
  await expect(page).toHaveURL("/series/");
  async function checkWidth(path: string) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator(".layout-three-column .reading-page")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBe(320);
  }
  await checkWidth("/series/");
  await checkWidth(topic);
  await checkWidth("/til/");
  await checkWidth("/projects/");
  await checkWidth("/uses/");
});
