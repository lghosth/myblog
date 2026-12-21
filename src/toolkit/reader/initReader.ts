import {
  preferenceKey,
  progressKey,
  readingProgress,
  readPreferences,
  readProgress,
} from "./preferences";

export function initReader(tools: HTMLElement) {
  const postId = tools.dataset.readerPost;
  const article = tools.closest("article");
  const content = article?.querySelector<HTMLElement>(".post-content");
  if (!postId || !content || article?.closest('[data-pagefind-ignore="all"]')) return;

  const frame = tools.closest(".layout-frame");
  const toggle = tools.querySelector<HTMLButtonElement>("[data-reader-toggle]")!;
  const panel = tools.querySelector<HTMLElement>("#reader-settings")!;
  const focus = tools.querySelector<HTMLButtonElement>("[data-reader-focus]")!;
  const reset = tools.querySelector<HTMLButtonElement>("[data-reader-reset]")!;
  const resume = tools.querySelector<HTMLButtonElement>("[data-reader-resume]")!;
  const remember = tools.querySelector<HTMLInputElement>("[name=remember]")!;
  const status = tools.querySelector<HTMLElement>('[role="status"]')!;
  const size = tools.querySelector<HTMLSelectElement>("[name=size]")!;
  const spacing = tools.querySelector<HTMLSelectElement>("[name=spacing]")!;
  const width = tools.querySelector<HTMLSelectElement>("[name=width]")!;
  const articleKey = progressKey(postId);

  function unavailable() {
    status.textContent = "浏览器无法访问本地存储，设置仅在当前页面生效。";
  }

  function read(key: string) {
    try {
      return localStorage.getItem(key);
    } catch {
      unavailable();
      return null;
    }
  }

  function save(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
      return true;
    } catch {
      unavailable();
      return false;
    }
  }

  const prefs = readPreferences(read(preferenceKey));
  const apply = () => {
    frame?.toggleAttribute("data-reader-focused", prefs.focus);
    focus.setAttribute("aria-pressed", String(prefs.focus));
    size.value = prefs.size;
    spacing.value = prefs.spacing;
    width.value = prefs.width;
    content.toggleAttribute("data-reader-adjusted", Boolean(prefs.width || prefs.size));
    content.style.fontSize = prefs.size;
    content.style.lineHeight = prefs.spacing;
    content.style.maxWidth = prefs.width;
    content.style.marginInline = prefs.width ? "auto" : "";
  };
  function update() {
    status.textContent = "";
    prefs.size = size.value;
    prefs.spacing = spacing.value;
    prefs.width = width.value;
    apply();
    save(preferenceKey, JSON.stringify(prefs));
  }
  for (const select of [size, spacing, width]) select.addEventListener("change", update);
  focus.addEventListener("click", () => {
    prefs.focus = !prefs.focus;
    update();
  });

  function expand(open: boolean) {
    toggle.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
  }
  toggle.addEventListener("click", () => expand(Boolean(panel.hidden)));
  tools.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden) return;
    expand(false);
    toggle.focus();
  });

  let timer: number | undefined;
  let last = readProgress(read(articleKey));
  function showProgress() {
    remember.checked = last !== null;
    resume.hidden = !last || Boolean(location.hash);
    if (last)
      resume.textContent = `继续阅读 · ${Math.min(99, Math.max(1, Math.round(last * 100)))}%`;
  }
  function cancel() {
    window.clearTimeout(timer);
    timer = undefined;
  }
  function setRecording(enabled: boolean) {
    cancel();
    if (save(articleKey, enabled ? "0" : null)) last = enabled ? 0 : null;
    showProgress();
  }
  remember.addEventListener("change", () => {
    status.textContent = "";
    setRecording(remember.checked);
  });
  reset.addEventListener("click", () => {
    Object.assign(prefs, readPreferences(null));
    apply();
    status.textContent = "已恢复默认设置并清除本文进度。";
    save(preferenceKey, null);
    setRecording(false);
  });

  // 仅在读者主动点击时跳转。先收起面板再按当前排版换算位置。
  resume.addEventListener("click", () => {
    if (!last || location.hash) return;
    expand(false);
    const { top, height } = content.getBoundingClientRect();
    const offset = Math.max(0, height - window.innerHeight) * last;
    content.tabIndex = -1;
    content.focus({ preventScroll: true });
    window.scrollTo({ top: window.scrollY + top + offset, behavior: "instant" });
  });

  const flush = () => {
    if (timer === undefined) return;
    cancel();
    const { top, height } = content.getBoundingClientRect();
    const ratio = readingProgress(top, height, window.innerHeight);
    if (ratio === null || ratio === last) return;
    // 其他标签页或浏览器清除记录后，不能由这里重新创建授权。
    if (readProgress(read(articleKey)) === null) {
      last = null;
      showProgress();
      return;
    }
    if (save(articleKey, String(ratio))) {
      last = ratio;
      if (!resume.hidden) showProgress();
    }
  };
  // 锚点定位产生的滚动不应替换进度。等用户主动继续浏览后再记录。
  let landing = Boolean(location.hash);
  const leaveAnchor = () => {
    landing = false;
  };
  for (const event of ["wheel", "touchmove", "keydown", "pointerdown"]) {
    window.addEventListener(event, leaveAnchor, { passive: true });
  }
  window.addEventListener(
    "scroll",
    () => {
      if (last === null || landing) return;
      cancel();
      timer = window.setTimeout(flush, 350);
    },
    { passive: true },
  );
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  window.addEventListener("hashchange", () => {
    landing = Boolean(location.hash);
    cancel();
    showProgress();
  });
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    last = readProgress(read(articleKey));
    showProgress();
  });

  apply();
  showProgress();
  tools.hidden = false;
}
