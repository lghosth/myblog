import themeConfig from "@/theme.config";
import { initPostPrefetch } from "../posts/prefetch";

initPostPrefetch();

// 当前布局使用完整文档导航。页面从浏览器往返缓存恢复时，继续使用原来的监听器。
const counter = document.querySelector<HTMLElement>("#site-uptime");
const start = Date.parse(counter?.dataset.created ?? "");
if (counter && Number.isFinite(start)) {
  const update = () => {
    const seconds = Math.max(0, Math.floor((Date.now() - start) / 1000));
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor(seconds / 3600) % 24;
    const minutes = Math.floor(seconds / 60) % 60;
    const isEnglish = counter.dataset.lang === "en" || document.documentElement.lang === "en";
    counter.textContent = isEnglish
      ? `${counter.dataset.prefix} ${days}d ${hours}h ${minutes}m ${seconds % 60}s`
      : `${counter.dataset.prefix} ${days} 天 ${hours} 小时 ${minutes} 分 ${seconds % 60} 秒`;
  };
  let timer: number | undefined;
  const resume = () => {
    if (timer !== undefined) return;
    update();
    timer = window.setInterval(update, 1000);
  };
  resume();
  window.addEventListener("pageshow", resume);
  window.addEventListener("pagehide", () => {
    window.clearInterval(timer);
    timer = undefined;
  });
}

const titles = themeConfig.visibilityTitle;
if (titles?.enable) {
  let original = document.title;
  let restoreTimer: number | undefined;
  const restore = () => {
    window.clearTimeout(restoreTimer);
    restoreTimer = undefined;
    document.title = original;
  };
  document.addEventListener("visibilitychange", () => {
    if (restoreTimer === undefined && document.hidden) original = document.title;
    window.clearTimeout(restoreTimer);
    document.title = (document.hidden ? titles.leaveTitle : titles.returnTitle) ?? original;
    restoreTimer = window.setTimeout(restore, titles.restoreDelay ?? 2500);
  });
  window.addEventListener("pagehide", restore);
}

const firework = themeConfig.mouseFirework;
if (firework) {
  const { count = 30, radius = 16, colors = [] } = firework;
  window.addEventListener("click", ({ clientX, clientY }) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!colors.length || count <= 0) return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:999999";
    document.body.append(canvas);
    const sparks = Array.from({ length: count }, (_, i) => {
      const angle = (2 * Math.PI * i) / count;
      const speed = ((Math.random() + 1) * radius) / 30;
      return {
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: 2 + Math.random() * 3,
      };
    });
    let frame = 0;
    function draw() {
      if (++frame >= 50 || !ctx) {
        canvas.remove();
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = 1 - frame / 50;
      for (const spark of sparks) {
        ctx.fillStyle = spark.color;
        ctx.beginPath();
        ctx.arc(
          clientX + spark.vx * frame,
          clientY + spark.vy * frame + 0.075 * frame * (frame - 1),
          spark.size,
          0,
          2 * Math.PI,
        );
        ctx.fill();
      }
      requestAnimationFrame(draw);
    }
    draw();
  });
}
