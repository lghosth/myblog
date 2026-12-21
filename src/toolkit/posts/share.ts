/** 只在用户操作中调用。旧版复制命令需要临时选区，结束后还原阅读位置。 */
export async function writeClipboard(text: string, container: HTMLElement = document.body) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // 浏览器可能拒绝异步剪贴板，但仍允许当前手势执行复制命令。
    }
  }

  const active = document.activeElement?.shadowRoot?.activeElement ?? document.activeElement;
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.cssText = "position:fixed;left:-9999px";
  container.append(textarea);
  try {
    textarea.select();
    if (!document.execCommand?.("copy")) throw new Error("复制失败");
  } finally {
    textarea.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
    if (range) {
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
}

export async function shareOrCopy(data: { title: string; url: string; text?: string }) {
  try {
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      await navigator.share(data);
      return "shared";
    }
  } catch (error) {
    // 取消分享时，不能擅自改写剪贴板。
    if (typeof error === "object" && error && "name" in error && error.name === "AbortError")
      return "cancelled";
  }
  await writeClipboard(data.text ? `${data.text}\n${data.url}` : data.url);
  return "copied";
}
