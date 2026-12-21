import { expect, it } from "vitest";
import { resolveExcerpt } from "./excerpt";

it("加密文章仅允许公开描述或占位文案", () => {
  const post = { data: { encrypted: true, description: "   " }, body: "private" };
  expect(resolveExcerpt(post, { aiSummary: "private summary" })).toBe("");
  post.data.description = "公开说明";
  expect(resolveExcerpt(post, { aiSummary: "private summary" })).toBe("公开说明");
  expect(resolveExcerpt(post, { encryptedExcerpt: "占位" })).toBe("占位");
});
