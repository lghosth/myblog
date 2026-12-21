import { describe, expect, it } from "vitest";
import { progressKey, readingProgress, readPreferences, readProgress } from "./preferences";

describe("阅读设置", () => {
  it.each([null, "{", "null", "false", "[]"])("无有效记录 %s 时不覆盖主题", (raw) => {
    expect(readPreferences(raw)).toEqual({ focus: false, size: "", spacing: "", width: "" });
  });

  it("只恢复控件支持的值，忽略无效字段", () => {
    const settings = { focus: true, size: "1.25rem", spacing: "1.6", width: "34rem" };
    expect(readPreferences(JSON.stringify(settings))).toEqual(settings);
    expect(
      readPreferences(
        JSON.stringify({
          focus: "true",
          size: "999vw",
          spacing: "1.6",
          width: "constructor",
        }),
      ),
    ).toEqual({ focus: false, size: "", spacing: "1.6", width: "" });
  });
});

describe("按文章记录进度", () => {
  it("保留完整文章 ID，区分关闭、开启和可续读", () => {
    expect(progressKey("a/post")).not.toBe(progressKey("post"));
    expect(readProgress(null)).toBeNull();
    expect(readProgress("0")).toBe(0);
    expect(readProgress("0.44")).toBe(0.44);
  });

  it.each(["", " ", "-0.1", "0x0", "1", "NaN", "Infinity", "true", "{}"])(
    "坏数据 %s 不开启记录",
    (raw) => {
      expect(readProgress(raw)).toBeNull();
    },
  );

  it("按正文可滚动距离计算，与封面、页脚和评论区高度无关", () => {
    expect(readingProgress(-600, 2000, 800)).toBe(0.5);
    expect(readingProgress(-1200, 3200, 800)).toBe(0.5);
    expect(readingProgress(-1199.5, 2000, 800)).toBe(0);
    expect(readingProgress(-3000, 2000, 800)).toBe(0);
  });

  it("停在文首或正文不足一屏时保留旧位置", () => {
    expect(readingProgress(250, 2000, 800)).toBeNull();
    expect(readingProgress(0, 2000, 800)).toBeNull();
    expect(readingProgress(-500, 600, 800)).toBeNull();
  });
});
