import { expect, it } from "vitest";
import { correctionIssue, friendIssue } from "./issues";

it("友链申请包含本站配置示例对应的填写项", () => {
  const url = new URL(friendIssue());
  expect(url.origin + url.pathname).toBe("https://github.com/lghosth/myblog/issues/new");
  expect(url.searchParams.get("title")).toContain("友链申请");
  for (const label of ["站点名称", "网址", "简介", "作者", "头像"]) {
    expect(url.searchParams.get("body")).toContain(label);
  }
});

it("纠错保留标题和规范链接中的中文与 URL 特殊字符", () => {
  const title = '测试 C++ & #主题？ 100% <a> + "引号"';
  const permalink = "https://blog.charolron.top/posts/%E6%B5%8B%E8%AF%95/";
  const url = new URL(correctionIssue(title, permalink));
  expect(url.origin + url.pathname).toBe("https://github.com/lghosth/myblog/issues/new");
  expect([...url.searchParams.keys()]).toEqual(["title", "body"]);
  expect(url.searchParams.get("title")).toContain(title);
  expect(url.searchParams.get("body")).toContain(permalink);
  expect(url.searchParams.get("body")).toContain("问题描述");
  expect(url.hash).toBe("");
});
