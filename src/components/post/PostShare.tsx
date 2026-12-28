import { createSignal, onCleanup, Show } from "solid-js";
import type { SiteLocale } from "@/toolkit/i18n/paths";
import { shareOrCopy, writeClipboard } from "@/toolkit/posts/share";
import "./post-share.css";

interface Props {
  url: string;
  title: string;
  copyTitle?: boolean;
  qrCode?: boolean;
  locale?: SiteLocale;
}

export default function PostShare(props: Props) {
  const isEnglish = () => props.locale === "en";
  const [copied, setCopied] = createSignal(false);
  const [error, setError] = createSignal("");
  const [qrVisible, setQrVisible] = createSignal(false);
  const [qrLoading, setQrLoading] = createSignal(false);
  const [qrDataUrl, setQrDataUrl] = createSignal("");
  let copiedTimer: number | undefined;
  onCleanup(() => clearTimeout(copiedTimer));

  async function share(useSystem: boolean) {
    setError("");
    try {
      if (useSystem) {
        const result = await shareOrCopy({ title: props.title, url: props.url });
        if (result !== "copied") return;
      } else {
        await writeClipboard(props.copyTitle ? `${props.title}\n${props.url}` : props.url);
      }
      setCopied(true);
      window.clearTimeout(copiedTimer);
      copiedTimer = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setError(
        isEnglish() ? "Copy failed. Please copy the link manually." : "复制失败，请手动复制链接。",
      );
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
      setError(
        isEnglish()
          ? "Failed to generate QR code. Please copy the link instead."
          : "二维码生成失败，请直接复制链接。",
      );
    } finally {
      setQrLoading(false);
    }
  }

  return (
    <section data-pagefind-ignore class="post-share" aria-labelledby="post-share-title">
      <div class="post-share__content">
        <div>
          <p class="post-share__eyebrow">Share</p>
          <h2 id="post-share-title">{isEnglish() ? "Share this post" : "分享这篇文章"}</h2>
          <p class="post-share__desc">
            {isEnglish()
              ? "Uses system share when available, or copies the link."
              : "使用系统分享，设备不支持时会复制链接。"}
          </p>
          <a class="post-share__fallback" href={props.url}>
            {props.url}
          </a>
        </div>
        <div class="post-share__actions">
          <button type="button" class="post-share__button" onClick={() => share(false)}>
            <span class="i-ri-link-m" aria-hidden="true" />
            <span aria-live="polite">
              {copied()
                ? isEnglish()
                  ? "Copied"
                  : "已复制"
                : isEnglish()
                  ? "Copy link"
                  : "复制链接"}
            </span>
          </button>
          <button
            type="button"
            class="post-share__button post-share__button--secondary"
            onClick={() => share(true)}
          >
            <span class="i-ri-share-line" aria-hidden="true" />
            {isEnglish() ? "System share" : "系统分享"}
          </button>
          <Show when={props.qrCode !== false}>
            <button
              type="button"
              class="post-share__button post-share__button--secondary"
              onClick={toggleQrCode}
              aria-expanded={qrVisible()}
            >
              <span class="i-ri-qr-code-line" aria-hidden="true" />
              {qrVisible()
                ? isEnglish()
                  ? "Hide QR"
                  : "收起二维码"
                : isEnglish()
                  ? "QR Code"
                  : "二维码"}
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
