import { writeClipboard } from "@/toolkit/posts/share";
import { ShadowSlotElement } from "./web-components-base";

/**
 * code-block 自定义元素（P3 迁移自 CodeBlock.svelte 的 <svelte:options customElement="code-block" />）
 *
 * 机制与原 svelte 版一致：
 * - 自定义元素带 open shadow DOM（基于 ShadowSlotElement 基类）
 * - Markdown 渲染出的 <code-block> 的 light DOM children（.astro-code pre）经 <slot> 分发进入 shadow DOM
 * - 阴影内 <style> 承载原有组件样式（含原 :global(code-block ...) 选择器）
 */
class CodeBlockElement extends ShadowSlotElement {
  static readonly COLLAPSE_THRESHOLD = 15;
  static icons: CodeBlockIcons | null = null;

  private container: HTMLElement | null = null;
  private isCollapsed = false;
  private shouldShowCollapse = false;
  private isFullscreen = false;
  private dialog: HTMLDialogElement | null = null;
  private savedOverflow = "";
  private copyTimer?: number;
  private isInGroup = false;
  private isMultiTab = false;
  private isDark = false;
  private codeLanguage = "";

  private collapseBtn: HTMLButtonElement | null = null;
  private contentContainer: HTMLElement | null = null;
  private copyBtn: HTMLButtonElement | null = null;
  private fullscreenBtn: HTMLButtonElement | null = null;
  private langText: HTMLSpanElement | null = null;
  private root: HTMLDivElement | null = null;

  protected override renderShadowMarkup(): string {
    return `
      <div class="codeblock">
        <div class="header">
          <div class="controls">
            <div class="dot red"></div>
            <div class="dot yellow"></div>
            <div class="dot green"></div>
            <span class="lang-text"></span>
          </div>
          <div class="actions">
            <span class="copy-status" role="status"></span>
            <button type="button" class="action-btn copy-btn" aria-label="Copy code"></button>
            <button type="button" class="action-btn fullscreen-btn" aria-label="Enter fullscreen"></button>
          </div>
        </div>
        <div class="content-container">
          <div class="content-wrapper" id="code-content"><slot></slot></div>
          <button type="button" class="collapse-btn" aria-controls="code-content" style="display:none;" aria-label="Expand code"></button>
        </div>
      </div>
      <dialog aria-label="全屏代码"></dialog>
    `;
  }

  protected override shadowStyleCss(): string {
    const icons = CodeBlockElement.icons ?? {};
    return CODEBLOCK_CSS.replaceAll("__ICON_COPY__", icons.copy ?? "")
      .replaceAll("__ICON_COPIED__", icons.copied ?? "")
      .replaceAll("__ICON_FULLSCREEN__", icons.fullscreen ?? "")
      .replaceAll("__ICON_FULLSCREEN_EXIT__", icons.fullscreenExit ?? "")
      .replaceAll("__ICON_ARROW_DOWN__", icons.arrowDown ?? "")
      .replaceAll("__ICON_ARROW_UP__", icons.arrowUp ?? "");
  }

  protected override themeTracked(): boolean {
    return true;
  }

  protected override onThemeChange(isDark: boolean) {
    this.isDark = isDark;
    this.renderThemeState();
  }

  protected override onDetach() {
    window.clearTimeout(this.copyTimer);
    if (this.isFullscreen) this.exitFullscreen();
  }

  protected override onShadowReady() {
    this.detectCodeGroup();
    this.onSlotChange();
  }

  protected override onSlotChange() {
    this.codeLanguage = this.getCodeLanguage();
    if (this.langText) this.langText.textContent = this.codeLanguage;
    this.checkCodeLength();
  }

  protected override bindDom() {
    if (!this.shadowRoot) return;

    this.dialog = this.shadowRoot.querySelector("dialog");
    this.dialog?.addEventListener("cancel", (event) => {
      event.preventDefault();
      this.exitFullscreen();
    });
    this.root = this.shadowRoot.querySelector(".codeblock");
    this.contentContainer = this.shadowRoot.querySelector(".content-container");
    this.container = this.shadowRoot.querySelector(".content-wrapper");
    this.copyBtn = this.shadowRoot.querySelector(".copy-btn");
    this.fullscreenBtn = this.shadowRoot.querySelector(".fullscreen-btn");
    this.langText = this.shadowRoot.querySelector(".lang-text");
    this.collapseBtn = this.shadowRoot.querySelector(".collapse-btn");

    this.copyBtn?.addEventListener("click", () => void this.copyCode());
    this.fullscreenBtn?.addEventListener("click", () => this.toggleFullscreen());
    this.collapseBtn?.addEventListener("click", () => this.toggleCollapse());
  }

  private getPreElement(): HTMLPreElement | undefined {
    const slot = this.container?.querySelector("slot");
    if (!(slot instanceof HTMLSlotElement)) {
      return undefined;
    }
    const assigned = slot.assignedElements({ flatten: true }) ?? [];
    return assigned.find((el): el is HTMLPreElement => el.tagName === "PRE");
  }

  private getCodeLanguage(): string {
    const pre = this.getPreElement();
    return pre?.dataset.language ?? "";
  }

  private checkCodeLength() {
    const pre = this.getPreElement();
    const code = pre?.querySelector("code") ?? pre;
    const count =
      code?.querySelectorAll(".line").length ||
      (code?.textContent ?? "").trimEnd().split(/\r?\n/).length;
    const long = count > CodeBlockElement.COLLAPSE_THRESHOLD;
    if (this.shouldShowCollapse !== long) this.isCollapsed = long;
    this.shouldShowCollapse = long;
    this.renderCollapseState();
  }

  private toggleCollapse() {
    // 折叠按钮仅在 shouldShowCollapse 时可见；防止不可见状态下的合成点击误翻转
    if (!this.shouldShowCollapse || this.isFullscreen) {
      return;
    }
    this.isCollapsed = !this.isCollapsed;
    this.renderCollapseState();
  }

  private detectCodeGroup() {
    const rootNode = this.getRootNode();
    const host = rootNode instanceof ShadowRoot ? rootNode.host : this;
    const group = host.closest(".tabs.code-group");
    if (!group) return;

    this.isInGroup = true;
    const tabCount = group.querySelectorAll(":scope > .tabs-panels > .tab-item").length;
    this.isMultiTab = tabCount > 1;
    this.renderGroupState();
  }

  private renderThemeState() {
    this.root?.classList.toggle("dark", this.isDark);
  }

  private renderGroupState() {
    this.root?.classList.toggle("in-group", this.isInGroup);
    this.root?.classList.toggle("in-multi-tab", this.isMultiTab);
  }

  private renderCollapseState() {
    if (!this.collapseBtn) return;

    // 折叠按钮仅在多行代码触发折叠时出现
    this.collapseBtn.style.display = this.shouldShowCollapse && !this.isFullscreen ? "" : "none";
    this.contentContainer?.classList.toggle("collapsed", this.isCollapsed && !this.isFullscreen);
    this.collapseBtn.setAttribute("aria-expanded", String(!this.isCollapsed || this.isFullscreen));
    this.collapseBtn.setAttribute(
      "aria-label",
      !this.shouldShowCollapse || this.isCollapsed ? "Expand code" : "Collapse code",
    );
    // 图标方向由折叠状态决定
    if (this.shouldShowCollapse) this.collapseBtn.dataset.collapsed = String(this.isCollapsed);
    else delete this.collapseBtn.dataset.collapsed;
  }

  private async copyCode() {
    const pre = this.getPreElement();
    if (!pre) return;

    const button = this.copyBtn;
    const status = this.root?.querySelector(".copy-status");
    if (!button || !status) return;
    window.clearTimeout(this.copyTimer);
    try {
      await writeClipboard(pre.textContent ?? "", this.root ?? document.body);
      button.dataset.copied = "true";
      status.textContent = "已复制";
    } catch {
      delete button.dataset.copied;
      status.textContent = "请手动复制";
    }
    this.copyTimer = window.setTimeout(() => {
      button.dataset.copied = "false";
      status.textContent = "";
    }, 3000);
  }

  private toggleFullscreen() {
    if (this.isFullscreen) return this.exitFullscreen();
    if (!this.root) return;
    this.savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    this.isFullscreen = true;
    this.renderFullscreenState();
    // 顶层模态框避免代码组的 overflow 或 transform 裁切全屏内容。
    if (this.dialog?.showModal) {
      try {
        this.dialog.append(this.root);
        this.dialog.showModal();
      } catch {
        this.dialog.before(this.root);
      }
    }
    if (!this.dialog?.open) {
      this.root.setAttribute("role", "dialog");
      this.root.setAttribute("aria-label", "全屏代码");
    }
    this.fullscreenBtn?.focus({ preventScroll: true });
    window.addEventListener("keydown", this.handleKeydown, true);
  }

  private exitFullscreen() {
    window.removeEventListener("keydown", this.handleKeydown, true);
    if (this.dialog?.open && this.root) {
      this.dialog.close();
      this.dialog.before(this.root);
    }
    this.root?.removeAttribute("role");
    this.root?.removeAttribute("aria-label");
    document.body.style.overflow = this.savedOverflow;
    this.isFullscreen = false;
    this.renderFullscreenState();
    this.fullscreenBtn?.focus({ preventScroll: true });
  }

  private renderFullscreenState() {
    this.root?.classList.toggle("fullscreen", this.isFullscreen);
    this.renderCollapseState();
    if (this.contentContainer) {
      this.contentContainer.tabIndex = this.isFullscreen ? 0 : -1;
      this.contentContainer.scrollTop = 0;
    }
    if (this.fullscreenBtn) {
      this.fullscreenBtn.dataset.fullscreen = String(this.isFullscreen);
      this.fullscreenBtn.setAttribute(
        "aria-label",
        this.isFullscreen ? "Exit fullscreen" : "Enter fullscreen",
      );
    }
  }

  private handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.exitFullscreen();
    } else if (event.key === "Tab") {
      const first = this.copyBtn;
      const last =
        this.getPreElement()?.tabIndex === 0 ? this.getPreElement() : this.contentContainer;
      const focused = this.shadowRoot?.activeElement ?? document.activeElement;
      if (focused === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
  };
}

export interface CodeBlockIcons {
  copy?: string;
  copied?: string;
  fullscreen?: string;
  fullscreenExit?: string;
  arrowDown?: string;
  arrowUp?: string;
}

export function registerCodeBlock(icons: CodeBlockIcons) {
  CodeBlockElement.icons = icons;
  if (typeof customElements !== "undefined" && !customElements.get("code-block")) {
    customElements.define("code-block", CodeBlockElement);
  }
}

const CODEBLOCK_CSS = `
  .codeblock {
    margin: 1.5rem 0;
    border-radius: 0.5rem;
    overflow: hidden;
    box-shadow: var(--codeblock-shadow);
    font-family: "Maple Mono", "Courier New", monospace;
  }
  .dark.codeblock { box-shadow: none; }
  .codeblock.in-group { margin: 0; border-radius: 0; box-shadow: none; }
  .codeblock.in-group.in-multi-tab .lang-text { display: none; }
  .header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 0.5rem 1rem; background-color: var(--surface-code-header);
    min-height: 1.5rem; border-top-right-radius: 0.5rem; border-top-left-radius: 0.5rem;
  }
  .controls { display: flex; align-items: center; gap: 0.6rem; margin-left: 0.8125rem; }
  .dot { width: 0.9375rem; height: 0.9375rem; border-radius: 50%; }
  .red { background: var(--codeblock-dot-red); }
  .yellow { background: var(--codeblock-dot-yellow); }
  .green { background: var(--codeblock-dot-green); }
  .lang-text { margin-left: 0.75rem; font-size: 1rem; color: var(--text-color-muted); text-transform: uppercase; }
  .copy-status { font-size: .8rem; align-self: center; }
  .actions { display: flex; flex-direction: row; gap: 0.75rem; padding-right: .5rem; color: var(--text-color-muted); }
  button:focus-visible { outline: 2px solid var(--primary-color, currentColor); outline-offset: 2px; }
  .action-btn, .collapse-btn {
    display: grid; place-items: center; padding: 0; border: 0; background: transparent; cursor: pointer;
    width: 2rem; height: 2rem; border-radius: .4rem;
  }
  .action-btn::before, .collapse-btn::before {
    content: ""; width: 1.15rem; height: 1.15rem;
    border: none; cursor: pointer; background-color: var(--codeblock-action-color);
    mask-size: contain; mask-repeat: no-repeat; mask-position: center;
    -webkit-mask-size: contain; -webkit-mask-repeat: no-repeat; -webkit-mask-position: center;
    transition: background-color 0.2s;
  }
  .copy-btn::before {
    mask-image: url(__ICON_COPY__); -webkit-mask-image: url(__ICON_COPY__); }
  .copy-btn[data-copied="true"]::before {
    mask-image: url(__ICON_COPIED__); -webkit-mask-image: url(__ICON_COPIED__);
  }
  .fullscreen-btn::before {
    mask-image: url(__ICON_FULLSCREEN__); -webkit-mask-image: url(__ICON_FULLSCREEN__); }
  .fullscreen-btn[data-fullscreen="true"]::before {
    mask-image: url(__ICON_FULLSCREEN_EXIT__); -webkit-mask-image: url(__ICON_FULLSCREEN_EXIT__);
  }
  .action-btn:hover::before, .collapse-btn:hover::before { background-color: var(--codeblock-action-hover-color); }
  .content-container { position: relative; transition: max-height 0.3s ease-in-out; }
  .content-container.collapsed { max-height: 18rem; overflow: hidden; }
  .content-container.collapsed::after {
    content: ""; position: absolute; bottom: 0; left: 0; right: 0; height: 100px;
    background: linear-gradient(to bottom, transparent, var(--codeblock-collapse-gradient-end));
    pointer-events: none;
  }
  .collapse-btn {
    position: absolute; bottom: 1rem; left: 50%; transform: translateX(-50%);
    border: 1px solid var(--border-color-muted); border-radius: 50%;
    z-index: 1; background: var(--surface-code-header); box-shadow: var(--codeblock-button-shadow);
  }
  .collapse-btn::before {
    mask-image: url(__ICON_ARROW_UP__); -webkit-mask-image: url(__ICON_ARROW_UP__);
  }
  .collapse-btn[data-collapsed="true"]::before {
    mask-image: url(__ICON_ARROW_DOWN__); -webkit-mask-image: url(__ICON_ARROW_DOWN__);
  }
  .codeblock:not(.fullscreen) .content-container:not(.collapsed):has(.collapse-btn[data-collapsed="false"]) { padding-bottom: 3.5rem; background: var(--surface-code); }
  dialog { padding: 0; border: 0; color: inherit; background: transparent; }
  dialog:not([open]) { display: none; }
  dialog[open] { width: 100%; height: 100%; max-width: none; max-height: none; }
  .content-wrapper {
    font-family: "Maple Mono", "Courier New", monospace;
  }
  .fullscreen {
    position: fixed; top: 0; left: 0; right: 0; bottom: 0;
    width: 100vw; height: 100vh; height: 100dvh; margin: 0; z-index: var(--z-fullscreen);
    border-radius: 0; animation: fullscreenIn 0.3s ease-out;
    display: flex; flex-direction: column; background-color: var(--codeblock-overlay-bg);
    backdrop-filter: blur(8px); padding: clamp(.5rem, 3vw, 2rem); box-sizing: border-box;
  }
  .fullscreen .header { border-radius: 0.5rem 0.5rem 0 0; }
  .fullscreen .content-container {
    flex: 1; overflow: auto; max-height: none !important;
    border-radius: 0 0 0.5rem 0.5rem;
  }
  .fullscreen .content-container.collapsed { max-height: none !important; }
  .fullscreen .content-container::after { display: none; }
  .fullscreen ::slotted(pre) { border-radius: 0 0 0.5rem 0.5rem !important; }
  @keyframes fullscreenIn {
    from { opacity: 0; transform: scale(0.95); }
    to { opacity: 1; transform: scale(1); }
  }
  @media (prefers-reduced-motion: reduce) {
    .fullscreen { animation: none; }
    .content-container, button::before { transition: none; }
  }
  @media (max-width: 480px) {
    .dot { display: none; }
    .header { padding-inline: .5rem; }
    .actions { gap: .25rem; }
  }
`;
