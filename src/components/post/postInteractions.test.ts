import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initPostInteractions } from "@/toolkit/posts/postInteractions";
import { initPostPrefetch } from "@/toolkit/posts/prefetch";

const writeText = vi.fn().mockResolvedValue(undefined);
let cleanup: (() => void) | undefined;

beforeEach(() => {
  vi.stubGlobal("navigator", { onLine: true, clipboard: { writeText } });
  document.head.innerHTML = '<link rel="canonical" href="https://blog.test/posts/demo/">';
  document.body.innerHTML =
    '<div class="post-content"><h2 id="章节"><a href="#章节">标题</a></h2><p>正文</p><p>正文</p><pre>code</pre><div id="after-code">正文</div></div><div class="encrypted-content"><p>非公开</p></div>';
});

afterEach(() => {
  cleanup?.();
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  document.head.replaceChildren();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup() {
  const root = document.querySelector<HTMLElement>(".post-content");
  if (!root) throw new Error("缺少正文");
  cleanup = initPostInteractions(root);
  return root;
}

function select(from: string, to = from) {
  const start = document.querySelector(from)?.firstChild;
  const end = document.querySelector(to)?.firstChild;
  if (!start || !end) throw new Error("缺少选区");
  const range = document.createRange();
  range.setStart(start, 0);
  range.setEnd(end, end.textContent?.length ?? 0);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  document.dispatchEvent(new Event("selectionchange"));
}

it("章节保留原锚点，重复段落有独立的链接，重复初始化不追加按钮", async () => {
  const root = setup();
  expect(initPostInteractions(root)).toBe(cleanup);
  const buttons = root.querySelectorAll<HTMLButtonElement>("button");
  expect(buttons.length).toBe(3);
  expect(root.querySelector("h2 a")?.getAttribute("href")).toBe("#章节");
  buttons[0].click();
  expect(writeText).toHaveBeenCalledWith(
    "https://blog.test/posts/demo/#" + encodeURIComponent("章节"),
  );
  buttons[2].click();
  const id = buttons[2].parentElement?.id;
  expect(id).toMatch(/^p-\w+-2$/);
  expect(writeText).toHaveBeenLastCalledWith("https://blog.test/posts/demo/#" + id);
  await vi.waitFor(() =>
    expect(document.querySelector('[role="status"]')?.textContent).toBe("链接已复制"),
  );
  cleanup?.();
  expect(root.querySelector("button")).toBeNull();
  root.prepend(document.createElement("p"));
  setup();
  expect(root.querySelector("p:last-of-type")?.id).toBe(id);
});

it("跨正文边界、代码和加密内容不出现划词入口", () => {
  setup();
  const encrypted = document.querySelector<HTMLElement>(".encrypted-content");
  if (encrypted) initPostInteractions(encrypted);
  expect(encrypted?.querySelector("button")).toBeNull();
  select(".post-content p", "#after-code");
  expect(document.querySelector(".post-selection-actions")?.hasAttribute("hidden")).toBe(true);
  for (const from of ["pre", ".encrypted-content p", ".post-content p"]) {
    select(from, from === ".post-content p" ? ".encrypted-content p" : from);
    expect(document.querySelector(".post-selection-actions")?.hasAttribute("hidden")).toBe(true);
  }
  expect(writeText).not.toHaveBeenCalled();
});

it("划词不自动复制，主动分享降级为选区与段落链接，Esc 取消后恢复焦点", async () => {
  const root = setup();
  select("p");
  const actions = document.querySelector<HTMLElement>(".post-selection-actions");
  expect(actions?.hidden).toBe(false);
  expect(writeText).not.toHaveBeenCalled();
  const share = actions?.querySelector("button");
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
  expect(document.activeElement).toBe(share);
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(document.activeElement).toBe(root.querySelector("p button"));
  expect(actions?.hidden).toBe(true);
  select("p");
  share?.click();
  expect(writeText).toHaveBeenCalledWith(
    "正文\nhttps://blog.test/posts/demo/#" + root.querySelector("p")?.id,
  );
  await vi.waitFor(() => expect(actions?.hidden).toBe(true));
});

it("仅预取有公开标记的本站文章，取消短停留，过滤外链、参数、正文伪标记，去重并限量", () => {
  vi.useFakeTimers();
  document.body.innerHTML = `<a href="/posts/private/"></a>
    <a data-prefetch-post href="https://external.test/posts/public/"></a>
    <a data-prefetch-post href="/posts/one/?q=1"></a>
    <div class="post-content"><a data-prefetch-post href="/posts/private/"></a></div>
    <a data-prefetch-post href="/about/"></a>
    <a data-prefetch-post href="/posts/skip/"></a>
    ${["one", "one", "two", "three", "four"].map((id) => `<a data-prefetch-post href="/posts/${id}/"></a>`).join("")}`;
  initPostPrefetch();
  for (const a of document.links) {
    a.dispatchEvent(new Event("mouseenter"));
    if (a.getAttribute("href")?.includes("skip")) a.dispatchEvent(new Event("mouseleave"));
  }
  expect(hints()).toEqual([]);
  vi.advanceTimersByTime(200);
  expect(hints()).toEqual(["/posts/one/", "/posts/two/", "/posts/three/"]);
});

it.each([{ saveData: true }, { effectiveType: "2g" }, { effectiveType: "3g" }])(
  "键盘聚焦尊重网络偏好 %o",
  (connection) => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { onLine: true, connection });
    document.body.innerHTML = '<a data-prefetch-post href="/posts/public/">文章</a>';
    initPostPrefetch();
    document.links[0].dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(200);
    expect(document.querySelector("link[rel=prefetch]")).toBeNull();
    vi.stubGlobal("navigator", { onLine: true });
    document.links[0].dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(200);
    expect(document.querySelector("link[rel=prefetch]")).not.toBeNull();
  },
);

const hints = () =>
  Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="prefetch"]'),
    (link) => new URL(link.href).pathname,
  );
