import { shareOrCopy, writeClipboard } from "./share";
import "@/styles/post-interactions.css";

const ignored =
  "pre, code-block, textarea, input, button, [contenteditable], [hidden], [data-pagefind-ignore], .encrypted-content, .spoiler, .tabs, .quiz-item, .quiz-group";
const initialized = new WeakMap<HTMLElement, () => void>();

// 按正文生成短锚点，插入无关段落不会使旧链接指向别处。保留作者指定的 id。
function assignAnchor(block: HTMLElement) {
  if (block.id) return;
  let hash = 0;
  for (const char of block.textContent.trim().replace(/\s+/g, " ")) {
    hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  }
  const base = `${block.matches("p") ? "p" : "section"}-${hash.toString(36)}`;
  let id = base;
  for (let i = 2; document.getElementById(id); i++) id = `${base}-${i}`;
  block.id = id;
}

function button(label: string) {
  const el = document.createElement("button");
  el.type = "button";
  el.title = label;
  el.setAttribute("aria-label", label);
  return el;
}

/** 只挂载公开文章的 .post-content。返回清理函数，允许重复初始化。 */
export function initPostInteractions(root: HTMLElement) {
  const previous = initialized.get(root);
  if (previous) return previous;
  if (root.closest(ignored)) return () => {};

  const base = new URL(
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? location.href,
  );
  base.search = "";
  base.hash = "";
  const title =
    document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? document.title;
  const address = (block?: Element | null) =>
    block?.id ? `${base.href}#${encodeURIComponent(block.id)}` : base.href;

  const status = document.createElement("div");
  status.className = "post-copy-status";
  status.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "post-selection-actions";
  actions.hidden = true;
  const share = button("分享选中文本");
  share.textContent = "分享选中文本";
  const close = button("关闭划词分享");
  close.textContent = "关闭";
  actions.append(share, close);
  document.body.append(status, actions);
  let timer: number | undefined;
  function notify(message: string) {
    window.clearTimeout(timer);
    status.textContent = message;
    timer = window.setTimeout(() => {
      status.textContent = "";
    }, 3000);
  }

  const excluded = root.querySelectorAll(ignored);
  const blocks = root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6,p");
  const controls: HTMLButtonElement[] = [];
  for (const block of blocks) {
    if (
      block.closest(ignored) ||
      !block.textContent.trim() ||
      block.querySelector("input,textarea,button")
    )
      continue;
    assignAnchor(block);
    const label = block.matches("p") ? "复制段落链接" : "复制章节链接";
    const copy = button(label);
    copy.className = "post-copy-anchor";
    const icon = document.createElement("span");
    icon.className = "i-ri-link-m";
    icon.setAttribute("aria-hidden", "true");
    copy.append(icon);
    copy.addEventListener("click", async () => {
      const url = address(block);
      try {
        await writeClipboard(url);
        notify("链接已复制");
      } catch {
        // 剪贴板不可用时，地址栏仍能提供可复制的永久链接。
        location.hash = encodeURIComponent(block.id);
        notify("复制失败，请手动复制地址栏链接");
      }
    });
    block.append(copy);
    controls.push(copy);
  }
  // 直接打开段落链接时，浏览器可能已尝试过定位，补一次滚动。
  if (location.hash) {
    const target = Array.from(blocks).find(
      (block) => block.id && `#${encodeURIComponent(block.id)}` === location.hash,
    );
    if (target?.matches("p")) target.scrollIntoView?.({ block: "start" });
  }

  let quote: { text: string; url: string } | undefined;
  let returnFocus: HTMLElement | undefined;
  function dismiss() {
    quote = undefined;
    actions.hidden = true;
    if (actions.contains(document.activeElement)) returnFocus?.focus({ preventScroll: true });
    returnFocus = undefined;
  }
  function clearQuote() {
    dismiss();
    window.getSelection()?.removeAllRanges();
  }
  function selectionChanged() {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) {
      if (!actions.contains(document.activeElement)) dismiss();
      return;
    }
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return dismiss();
    const start =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const end =
      range.endContainer instanceof Element ? range.endContainer : range.endContainer.parentElement;
    if (start?.closest(ignored) || end?.closest(ignored)) return dismiss();
    // 跨段选择也不得夹带代码、剧透或交互控件中的文本。
    for (const node of excluded) {
      if (range.intersectsNode(node)) return dismiss();
    }
    const text = selection.toString().trim();
    if (!text) return dismiss();
    const block = start?.closest("p,h1,h2,h3,h4,h5,h6");
    quote = { text, url: address(block) };
    returnFocus = block?.querySelector<HTMLButtonElement>(".post-copy-anchor") ?? undefined;
    actions.hidden = false;
  }
  function keydown(event: KeyboardEvent) {
    if (!quote || event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      clearQuote();
    } else if (
      event.key === "Tab" &&
      !event.shiftKey &&
      !actions.contains(document.activeElement) &&
      (document.activeElement === document.body || root.contains(document.activeElement))
    ) {
      event.preventDefault();
      share.focus({ preventScroll: true });
    }
  }
  share.addEventListener("mousedown", (event) => event.preventDefault());
  share.addEventListener("click", async () => {
    if (!quote) return;
    try {
      const result = await shareOrCopy({ title, ...quote });
      if (result === "copied") notify("选中文本和链接已复制");
      if (result !== "cancelled") clearQuote();
    } catch {
      notify("分享失败，请手动复制选中文本");
    }
  });
  close.addEventListener("click", clearQuote);
  actions.addEventListener("focusout", (event) => {
    if (event.relatedTarget instanceof Node && !actions.contains(event.relatedTarget)) dismiss();
  });
  document.addEventListener("selectionchange", selectionChanged);
  document.addEventListener("keydown", keydown);
  const cleanup = () => {
    window.clearTimeout(timer);
    document.removeEventListener("selectionchange", selectionChanged);
    document.removeEventListener("keydown", keydown);
    controls.forEach((control) => control.remove());
    actions.remove();
    status.remove();
    initialized.delete(root);
  };
  initialized.set(root, cleanup);
  return cleanup;
}
