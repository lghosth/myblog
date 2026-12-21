import { expect, test } from "@playwright/test";
import { POSTS } from "../support/routes";

const id = "ai-coding-workflow-terminal-tmux";
test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", (route) => route.abort());
});

test("@regression 公开 Markdown、代码汇总与索引排除私密内容", async ({ request }) => {
  const index = await (await request.get("/llms.txt")).text();
  expect(index).toContain("/markdown/" + id + ".md");
  expect(index).not.toMatch(/encrypted-test|sticky-example|PrivateLinkCanary/);
  const markdown = await (await request.get("/markdown/" + id + ".md")).text();
  expect(markdown).toContain("[dotfiles](https://github.com/lghosth/dotfiles)");
  expect(markdown).toContain("`[codex:repo]`");
  expect(markdown).not.toMatch(/<Note|TechnicalDemo|readingGuide:|data-demo|draft: false/);
  const excluded = [
    "markdown/encrypted-test",
    "code/encrypted-test",
    "markdown/sticky-example",
    "code/who-owns-the-automation-layer",
  ];
  const results = await Promise.all(excluded.map((path) => request.get("/" + path + ".md")));
  for (const response of results) expect(response.status()).toBe(404);
});

test("@regression 阅读指南、下载和剪贴板回退", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await context.grantPermissions(["clipboard-write", "clipboard-read"]);
  await page.goto(POSTS.aiWorkflow);
  const tools = page.getByRole("complementary", { name: "阅读工具" });
  await tools.getByText("阅读指南", { exact: true }).click();
  await expect(tools.getByLabel("摘要")).toContainText("后台面板");
  await expect(tools.getByLabel("延伸阅读").getByRole("link")).toHaveAttribute(
    "href",
    "/posts/ai-coding-workflow-pi-herdr/",
  );
  const title = tools.locator(".ai-similar-posts__name");
  expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const task = tools.getByRole("checkbox").first();
  await task.check();
  await expect(task).toBeChecked();
  await tools.getByText("导出与复制").click();
  const download = page.waitForEvent("download");
  await tools.getByText("下载 Markdown").click();
  expect((await download).suggestedFilename()).toBe(id + ".md");
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await tools.getByText("复制 Markdown").click();
  await expect.poll(clipboard).toMatch(/^# 我的 AI 编程工作流/);
  await tools.getByText("复制阅读提示词与全文").click();
  await expect.poll(clipboard).toMatch(/^请仅根据下方原文[\s\S]*tmux rename-window/);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await tools.getByText("复制全部代码").click();
  await expect(tools.getByRole("textbox")).toHaveValue(/代码汇总[\s\S]*tmux rename-window/);
});

test("@regression tmux 演示展开后加载，支持键盘与窗口事件", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(POSTS.aiWorkflow);
  const demo = page.locator("technical-demo");
  await expect(demo.locator("output")).toHaveCount(0);
  await demo.locator("summary").press("Enter");
  const output = demo.locator("output");
  await expect(output).toContainText("[codex:astro-blog]");
  await demo.getByLabel("项目目录").fill("/work/my-project-folder");
  await demo.getByText("UserPromptSubmit").click();
  await expect(output).toContainText("◈ [codex:my-proj...]");
  await demo.getByText("PermissionRequest").click();
  await expect(output).toContainText("!! [codex:");
  await demo.getByText("Stop", { exact: true }).click();
  await expect(output).toContainText("空闲");
  await demo.getByText("SessionEnd", { exact: true }).click();
  await expect(output).toContainText("恢复自动命名");
  await demo.getByRole("combobox").selectOption("opencode");
  await expect(demo.getByText("PermissionRequest")).toBeDisabled();
  await demo.getByText("重置演示").click();
  await expect(output).toContainText("[codex:astro-blog]");
  expect(await demo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test.describe("无脚本阅读", () => {
  test.use({ javaScriptEnabled: false });

  test("@regression 正文、代码、指南和下载保留，隐藏不可用的操作", async ({ page }) => {
    await page.goto(POSTS.aiWorkflow);
    await expect(page.locator(".post-content > p").first()).toBeVisible();
    await expect(page.locator("code-block pre").first()).toBeVisible();
    await expect(page.locator("[data-reader-post]")).toBeHidden();
    await expect(page.locator(".post-share__actions")).toBeHidden();
    await expect(page.locator(".post-share__fallback")).toBeVisible();
    await page.locator(".reading-guide summary").press("Enter");
    await expect(page.locator(".reading-guide fieldset")).toBeVisible();
    await page.locator(".reading-exports summary").press("Enter");
    await expect(page.locator(".reading-exports a[download]")).toHaveAttribute(
      "href",
      "/markdown/" + id + ".md",
    );
    await expect(page.locator(".reading-exports").getByRole("button")).toHaveCount(0);
    await page.locator("technical-demo summary").press("Enter");
    await expect(page.locator("technical-demo")).toContainText("需要启用 JavaScript", {
      useInnerText: true,
    });
    await expect(page.locator("technical-demo")).not.toContainText("正在加载");
  });
});
