const demos = {
  tmux: () => import("./TmuxDemo"),
  "goal-tokens": () => import("./GoalTokensDemo"),
  "kettu-sessions": () => import("./KettuStatsDemo"),
};
export type DemoName = keyof typeof demos;

function isDemo(name: string): name is DemoName {
  return Object.hasOwn(demos, name);
}

class TechnicalDemo extends HTMLElement {
  private dispose?: () => void;

  connectedCallback() {
    const details = this.querySelector("details");
    const body = this.querySelector<HTMLElement>("[data-demo-body]");
    const name = this.dataset.demo;
    if (!details || !body || !name || !isDemo(name)) return;
    const controller = new AbortController();
    let unmount: (() => void) | undefined;
    this.dispose = () => {
      controller.abort();
      unmount?.();
    };
    const isEn =
      this.dataset.lang === "en" || document.documentElement.lang.toLowerCase().startsWith("en");
    const load = async () => {
      if (!details.open || unmount || body.hasAttribute("aria-busy")) return;
      body.setAttribute("aria-busy", "true");
      body.textContent = isEn ? "Loading interactive demo…" : "正在加载本地演示…";
      try {
        const { mount } = await demos[name]();
        if (controller.signal.aborted) return;
        body.replaceChildren();
        unmount = mount(body);
      } catch {
        body.textContent = isEn
          ? "Failed to load demo. Collapse and reopen to retry."
          : "演示加载失败，请收起后重新展开。";
      } finally {
        body.removeAttribute("aria-busy");
      }
    };
    details.addEventListener("toggle", load, { signal: controller.signal });
    void load();
  }

  disconnectedCallback() {
    this.dispose?.();
  }
}

if (!customElements.get("technical-demo")) customElements.define("technical-demo", TechnicalDemo);
