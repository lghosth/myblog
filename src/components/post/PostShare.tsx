import { createSignal, onCleanup, Show } from "solid-js";
import "./post-share.css";

interface Props {
  url: string;
  title: string;
  copyTitle?: boolean;
  qrCode?: boolean;
}

async function writeClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.cssText = "position:fixed;left:-9999px";
  document.body.append(textarea);
  try {
    textarea.select();
    if (!document.execCommand("copy")) throw new Error("复制失败");
  } finally {
    textarea.remove();
  }
}

export default function PostShare(props: Props) {
  const [copied, setCopied] = createSignal(false);
  const [error, setError] = createSignal("");
  const [qrVisible, setQrVisible] = createSignal(false);
  const [qrLoading, setQrLoading] = createSignal(false);
  const [qrDataUrl, setQrDataUrl] = createSignal("");
  let copiedTimer: number | undefined;
  onCleanup(() => clearTimeout(copiedTimer));

  async function copyToClipboard() {
    setError("");
    try {
      await writeClipboard(props.copyTitle ? `${props.title}\n${props.url}` : props.url);
      setCopied(true);
      window.clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setError("复制失败，请手动复制链接。");
    }
  }

  async function toggleQrCode() {
    setError("");
    const open = !qrVisible();
    setQrVisible(open);
    if (!open || qrDataUrl() || qrLoading()) return;

    setQrLoading(true);
    try {
      // 只有首次展开时才下载编码器，收起再展开直接复用图片。
      const { default: QRCode } = await import("qrcode");
      setQrDataUrl(
        await QRCode.toDataURL(props.url, {
          width: 240,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#2f2f46", light: "#ffffff" },
        }),
      );
    } catch {
      setQrVisible(false);
      setError("二维码生成失败，请直接复制链接。");
    } finally {
      setQrLoading(false);
    }
  }

  return (
    <section class="post-share" aria-labelledby="post-share-title">
      <div class="post-share__content">
        <div>
          <p class="post-share__eyebrow">Share</p>
          <h2 id="post-share-title">分享这篇文章</h2>
          <p class="post-share__desc">觉得有帮助的话，可以复制链接或用二维码分享给朋友。</p>
          <a class="post-share__fallback" href={props.url}>
            {props.url}
          </a>
        </div>
        <div class="post-share__actions">
          <button type="button" class="post-share__button" onClick={copyToClipboard}>
            <span class="i-ri-link-m" aria-hidden="true" />
            {copied() ? "已复制" : "复制链接"}
          </button>
          {/* 保留 Pagefind 提取两段按钮文字时的分隔符。 */}{" "}
          <Show when={props.qrCode !== false}>
            <button
              type="button"
              class="post-share__button post-share__button--secondary"
              onClick={toggleQrCode}
              aria-expanded={qrVisible()}
            >
              <span class="i-ri-qr-code-line" aria-hidden="true" />
              {qrVisible() ? "收起二维码" : "二维码"}
            </button>
          </Show>
        </div>
      </div>
      <Show when={error()}>
        <p class="post-share__message" role="status">
          {error()}
        </p>
      </Show>
      <Show when={props.qrCode !== false && qrVisible()}>
        <div class="post-share__qr" aria-live="polite">
          <Show
            when={!qrLoading() && qrDataUrl()}
            fallback={<div class="post-share__qr-placeholder">生成中...</div>}
          >
            <img src={qrDataUrl()} alt={`扫码打开：${props.title}`} width="240" height="240" />
            <p>扫码打开本文</p>
          </Show>
        </div>
      </Show>
    </section>
  );
}
