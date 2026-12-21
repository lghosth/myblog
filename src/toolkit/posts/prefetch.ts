function prefersLessData() {
  const connection: { saveData?: boolean; effectiveType?: string } | undefined = Reflect.get(
    navigator,
    "connection",
  );
  return (
    !navigator.onLine ||
    document.hidden ||
    connection?.saveData ||
    ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "") ||
    window.matchMedia?.("(prefers-reduced-data: reduce)").matches
  );
}

/** 仅绑定由模板标明的公开文章入口，短暂停留、离开和重复聚焦都不会多发请求。 */
export function initPostPrefetch() {
  const seen = new Set<string>();
  for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
    "a[data-prefetch-post][href]",
  )) {
    if (anchor.closest(".post-content, .encrypted-content, [data-pagefind-ignore=all]")) continue;
    let timer: number | undefined;
    const cancel = () => window.clearTimeout(timer);
    const schedule = () => {
      cancel();
      if (prefersLessData() || seen.size >= 3) return;
      timer = window.setTimeout(() => {
        if (
          prefersLessData() ||
          seen.size >= 3 ||
          !anchor.isConnected ||
          anchor.hasAttribute("download")
        )
          return;
        if (
          anchor.origin !== location.origin ||
          anchor.search ||
          anchor.hash ||
          anchor.pathname === location.pathname ||
          !/^\/posts\/.+\/$/.test(anchor.pathname) ||
          seen.has(anchor.href)
        )
          return;
        seen.add(anchor.href);
        const link = document.createElement("link");
        link.rel = "prefetch";
        link.as = "document";
        link.referrerPolicy = "no-referrer";
        link.href = anchor.href;
        document.head.append(link);
      }, 160);
    };
    anchor.addEventListener("mouseenter", schedule);
    anchor.addEventListener("focus", schedule);
    anchor.addEventListener("mouseleave", cancel);
    anchor.addEventListener("blur", cancel);
  }
}
