import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import "./tmux.css";

const icons = { codex: "◈", claude: "✻", opencode: "⬡" };
const eventsZh = {
  SessionStart: "空闲",
  UserPromptSubmit: "生成中",
  PermissionRequest: "等待确认",
  Stop: "空闲",
  SessionEnd: "恢复自动命名",
};
const eventsEn = {
  SessionStart: "Idle",
  UserPromptSubmit: "Generating",
  PermissionRequest: "Needs attention",
  Stop: "Idle",
  SessionEnd: "Auto-rename restored",
};
function isEvent(value: string): value is keyof typeof eventsZh {
  return Object.hasOwn(eventsZh, value);
}
type EventName = keyof typeof eventsZh;
type Cli = keyof typeof icons;

export default function TmuxDemo(props: { isEn?: boolean }) {
  const isEn = () => Boolean(props.isEn);
  const events = () => (isEn() ? eventsEn : eventsZh);
  const [cli, setCli] = createSignal<Cli>("codex");
  const [dir, setDir] = createSignal("astro-blog");
  const [event, setEvent] = createSignal<EventName>("SessionStart");
  const label = () => {
    const directory = dir().trim().split("/").findLast(Boolean) || "repo";
    if (event() === "SessionEnd") return directory;
    const chars = Array.from(directory);
    const short = chars.length > 10 ? chars.slice(0, 7).join("") + "..." : directory;
    const prefix =
      event() === "UserPromptSubmit"
        ? icons[cli()] + " "
        : event() === "PermissionRequest"
          ? "!! "
          : "";
    return prefix + "[" + cli() + ":" + short + "]";
  };

  return (
    <div class="tmux-demo">
      <p>
        {isEn()
          ? "Pick a CLI and fire lifecycle events to see how the tmux window label reacts. Simulated purely in-browser."
          : "选择工具并触发事件，看看底栏怎样变化。演示只在浏览器内模拟，不执行命令。"}
      </p>
      <div>
        <label>
          {isEn() ? "CLI" : "工具"}
          <select
            value={cli()}
            onChange={(e) => {
              const value = e.currentTarget.value;
              if (value === "codex" || value === "claude" || value === "opencode") setCli(value);
              setEvent("SessionStart");
            }}
          >
            <option value="codex">Codex</option>
            <option value="claude">Claude Code</option>
            <option value="opencode">opencode</option>
          </select>
        </label>
        <label>
          {isEn() ? "Repository dir" : "项目目录"}
          <input
            value={dir()}
            maxLength={64}
            placeholder="repo"
            onInput={(e) => setDir(e.currentTarget.value)}
          />
        </label>
      </div>
      <output aria-live="polite">
        <span>1: {label()}</span>
        <span>{events()[event()]}</span>
      </output>
      <div role="group" aria-label={isEn() ? "Trigger session events" : "触发会话事件"}>
        <For each={Object.keys(eventsZh).filter(isEvent)}>
          {(name) => (
            <button
              type="button"
              aria-pressed={event() === name}
              disabled={cli() === "opencode" && name === "PermissionRequest"}
              onClick={() => setEvent(name)}
            >
              {name}
            </button>
          )}
        </For>
        <button
          type="button"
          onClick={() => {
            setEvent("SessionStart");
            setCli("codex");
            setDir("astro-blog");
          }}
        >
          {isEn() ? "Reset" : "重置演示"}
        </button>
      </div>
      <p>
        {cli() === "opencode"
          ? isEn()
            ? "The opencode plugin does not emit an attention state."
            : "opencode 插件没有等待确认这一档。"
          : isEn()
            ? "Stop keeps the idle label; SessionEnd hands window naming back to tmux."
            : "Stop 保留空闲标签，SessionEnd 把命名权交还给 tmux。"}
      </p>
    </div>
  );
}

export function mount(target: HTMLElement) {
  const isEn =
    target.closest("[data-lang]")?.getAttribute("data-lang") === "en" ||
    document.documentElement.lang.toLowerCase().startsWith("en");
  return render(() => <TmuxDemo isEn={isEn} />, target);
}
