import { expect, test } from "@playwright/test";

const articleUrl = "/posts/ai-coding-workflow-long-horizon-acp/";

test.beforeEach(async ({ page }) => {
  await page.route("https://**/*", (route) => route.abort());
});

test("@regression 长程工作流文章包含阅读指南与按需加载的交互式图表", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto(articleUrl);
  // 草稿未发布时不生成页面；转为正式发布后自动恢复验证。
  test.skip(response?.status() === 404, "文章当前为 draft，未纳入本次构建");

  // 阅读指南已接入且可展开
  const tools = page.getByRole("complementary", { name: "阅读工具" });
  await tools.getByText("阅读指南", { exact: true }).click();
  await expect(tools.getByLabel("摘要")).toContainText("Kettu 控制面");
  await expect(tools.getByRole("checkbox")).toHaveCount(4);

  // /goal 上下文曲线演示：默认折叠，展开后按需加载
  const goalDemo = page.locator('technical-demo[data-demo="goal-tokens"]');
  await expect(goalDemo.locator(".wf-chart-box")).toHaveCount(0);
  await goalDemo.locator("summary").press("Enter");
  await expect(goalDemo.locator(".wf-chart-detail")).toContainText("78.5 万 token");
  await goalDemo.getByRole("button", { name: /压缩后/ }).click();
  await expect(goalDemo.locator(".wf-chart-detail")).toContainText("14.6 万 token");
  await goalDemo.getByRole("button", { name: "任务 B 上下文曲线" }).click();
  await expect(goalDemo.locator(".wf-chart-detail")).toContainText("78.2 万 token");
  await goalDemo.getByRole("button", { name: "累计扫描总 Token" }).click();
  await goalDemo.getByRole("button", { name: /58 轮老会话/ }).click();
  await expect(goalDemo.locator(".wf-chart-detail")).toContainText("7.00 亿 token");
  expect(await goalDemo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

  // Kettu 18 天会话统计演示
  const statsDemo = page.locator('technical-demo[data-demo="kettu-sessions"]');
  await expect(statsDemo.locator(".wf-chart-box")).toHaveCount(0);
  await statsDemo.locator("summary").press("Enter");
  await expect(statsDemo.locator(".wf-chart-detail")).toContainText("12-16：共 33 个会话");
  await statsDemo.getByRole("button", { name: "仅看派生子会话" }).click();
  await statsDemo.getByRole("button", { name: "Harness 构成" }).click();
  await expect(statsDemo.locator(".wf-chart-detail")).toContainText("Codex：90 个");
  await statsDemo.getByRole("button", { name: /Pi/ }).click();
  await expect(statsDemo.locator(".wf-chart-detail")).toContainText("Pi：12 个");
  await statsDemo.getByRole("button", { name: "任务类型分布" }).click();
  await statsDemo.getByRole("button", { name: /个人博客重构/ }).click();
  await expect(statsDemo.locator(".wf-chart-detail")).toContainText("Codex 11 · Antigravity 3");
  await statsDemo.getByRole("button", { name: "三路并行时间线" }).click();
  await statsDemo.getByRole("button", { name: /03 合并集成与双站回归/ }).click();
  await expect(statsDemo.locator(".wf-chart-detail")).toContainText("00:59–01:08");
  expect(await statsDemo.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
