import { cleanup, render } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import PostShare from "./PostShare";

const { toDataURL } = vi.hoisted(() => ({ toDataURL: vi.fn() }));
vi.mock("qrcode", () => ({ default: { toDataURL } }));
const url = "https://blog.example/posts/demo/";
const title = "测试文章";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("文章分享", () => {
  it("默认只复制永久链接，可选择带标题并隐藏二维码", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const view = render(() => <PostShare url={url} title={title} />);
    view.getByText("复制链接").click();
    expect(await view.findByText("已复制")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(url);
    view.unmount();
    const withTitle = render(() => <PostShare url={url} title={title} copyTitle qrCode={false} />);
    expect(withTitle.queryByText("二维码")).toBeNull();
    withTitle.getByText("复制链接").click();
    expect(writeText).toHaveBeenLastCalledWith(`${title}\n${url}`);
  });

  it("旧浏览器复制失败时显示提示、保留手动链接并清理临时文本框", async () => {
    vi.stubGlobal("navigator", {});
    const view = render(() => <PostShare url={url} title={title} />);
    view.getByText("复制链接").click();
    expect((await view.findByRole("status")).textContent).toContain("复制失败");
    expect(view.getByRole("link").getAttribute("href")).toBe(url);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("按需生成二维码，失败可重试，再次展开复用同一图片", async () => {
    toDataURL
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue("data:image/png;base64,AAAA");
    const view = render(() => <PostShare url={url} title={title} />);
    expect(toDataURL).not.toHaveBeenCalled();
    const button = view.getByText("二维码");
    button.click();
    expect((await view.findByRole("status")).textContent).toContain("二维码生成失败");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    button.click();
    expect(await view.findByAltText(`扫码打开：${title}`)).toBeTruthy();
    expect(toDataURL).toHaveBeenCalledWith(url, expect.objectContaining({ width: 240 }));
    button.click();
    expect(view.queryByRole("img")).toBeNull();
    button.click();
    expect(view.getByRole("img")).toBeTruthy();
    expect(toDataURL).toHaveBeenCalledTimes(2);
  });
});

it("只在点击后打开系统分享，取消不会覆盖剪贴板", async () => {
  const share = vi
    .fn()
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new DOMException("cancel", "AbortError"));
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { share, clipboard: { writeText } });
  const view = render(() => <PostShare url={url} title={title} />);
  expect(share).not.toHaveBeenCalled();
  const button = view.getByText("系统分享");
  button.click();
  expect(share).toHaveBeenCalledWith({ url, title });
  button.click();
  await Promise.resolve();
  expect(writeText).not.toHaveBeenCalled();
  expect(view.queryByRole("status")).toBeNull();
});

it("系统分享被拒时复制链接，剪贴板也被拒时尝试旧版命令并恢复焦点", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("denied"));
  vi.stubGlobal("navigator", {
    share: vi.fn().mockRejectedValue(new Error("denied")),
    clipboard: { writeText },
  });
  const copy = vi.fn().mockReturnValue(true);
  Object.defineProperty(document, "execCommand", { configurable: true, value: copy });
  try {
    const view = render(() => <PostShare url={url} title={title} />);
    const button = view.getByText("系统分享");
    button.focus();
    button.click();
    expect(await view.findByText("已复制")).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(copy).toHaveBeenCalledWith("copy");
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  } finally {
    Reflect.deleteProperty(document, "execCommand");
  }
});
