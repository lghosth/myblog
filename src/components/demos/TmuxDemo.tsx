import { createSignal, For } from "solid-js";
import { render } from "solid-js/web";
import "./tmux.css";

const icons = { codex: "◈", claude: "✻", opencode: "⬡" };
const events = {
  SessionStart: "空闲",
  UserPromptSubmit: "生成中",
  PermissionRequest: "等待确认",
  Stop: "空闲",
  SessionEnd: "恢复自动命名",
};
function isEvent(value: string): value is keyof typeof events {
  return Object.hasOwn(events, value);
}
type EventName = keyof typeof events;
type Cli = keyof typeof icons;

export default function TmuxDemo() {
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
      <p>选择工具并触发事件，看看底栏怎样变化。演示只在浏览器内模拟，不执行命令。</p>
      <div>
        <label>
          工具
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
          项目目录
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
        <span>{events[event()]}</span>
      </output>
      <div role="group" aria-label="触发会话事件">
        <For each={Object.keys(events).filter(isEvent)}>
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
          重置演示
        </button>
      </div>
      <p>
        {cli() === "opencode"
          ? "opencode 插件没有等待确认这一档。"
          : "Stop 保留空闲标签，SessionEnd 把命名权交还给 tmux。"}
      </p>
    </div>
  );
}

export function mount(target: HTMLElement) {
  return render(() => <TmuxDemo />, target);
}
