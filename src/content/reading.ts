// 顺序由专题编排决定。所有出处在构建时与公开文章集合核对。
const terminal = "ai-coding-workflow-terminal-tmux";
const extensions = "ai-coding-workflow-pi-herdr";
const longHorizon = "ai-coding-workflow-long-horizon-acp";

export const topics = [
  {
    slug: "ai-coding-workflow",
    title: "AI 编程工作流",
    description:
      "先让 tmux 的窗口标签显示每个 AI 会话的状态，再用 pi 扩展和 herdr 管理多个智能体，最后过渡到多会话控制面与工作流编排。",
    ids: [terminal, extensions, longHorizon],
  },
];

export const notes = [
  {
    source: terminal,
    title: "让 tmux 窗口名跟着 AI 会话变",
    text: "把 Codex、Claude Code 的 hook 和 opencode 的插件事件交给同一个脚本，用 tmux rename-window 把忙碌、空闲和等待确认写进窗口名。每个 CLI 单独开一个窗口，分屏里的两个会话就不会互相改掉标签。",
  },
];

export const projects = [
  {
    source: terminal,
    name: "dotfiles",
    description:
      "日常开发环境的配置文件。文章里用到的 tmux 快捷键让新窗口和分屏继承当前目录，切换任务时可以少敲一次 cd。",
  },
  {
    source: terminal,
    name: "tmux-ai-cli-status",
    description:
      "独立的 tmux 状态联动脚本。把多个 AI CLI 的运行状态显示在窗口标签上，方便找到正在等确认的会话。",
  },
];

export const tools = [
  {
    source: terminal,
    name: "tmux",
    description:
      "按项目拆分会话，让每个 AI CLI 占一个窗口。离开终端后会话继续运行，回来时从底栏查看进度。",
  },
  {
    source: extensions,
    name: "pi",
    description: "把用量记录、实验监控和任务分派写成扩展，通过事件和工具接口接入同一个编程入口。",
  },
  {
    source: extensions,
    name: "herdr",
    description:
      "把多个智能体放在不同面板里，集中查看哪些进程还在运行、哪些任务需要接手，断线后恢复工作区。",
  },
];
