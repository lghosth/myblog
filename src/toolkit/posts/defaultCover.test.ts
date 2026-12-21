import { expect, it } from "vitest";
import { defaultCover } from "./defaultCover";
it("封面取决于文章路径，与调用顺序无关", () => {
  const covers = ["a", "b", "c"];
  const slugs = ["文章/一", "文章/二", "post"];
  const result = slugs.map((slug) => defaultCover(slug, covers));
  expect(slugs.toReversed().map((slug) => defaultCover(slug, covers))).toEqual(result.toReversed());
  expect(new Set(result).size).toBeGreaterThan(1);
  expect(() => defaultCover("post", [])).toThrow();
});
