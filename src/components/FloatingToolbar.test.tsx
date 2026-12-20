import { cleanup, render } from "@solidjs/testing-library";
import { afterEach, describe, expect, it } from "vitest";

import FloatingToolbar from "./FloatingToolbar";

describe("FloatingToolbar", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("renders default top button without player buttons when player is absent", () => {
    const { container } = render(() => <FloatingToolbar hasNyxPlayer={false} />);
    const topBtn = container.querySelector(".tool.top button");
    expect(topBtn).not.toBeNull();

    const nyxShowBtn = container.querySelector("#nyx-show-btn");
    const nyxPlayBtn = container.querySelector("#nyx-play-btn");
    expect(nyxShowBtn).toBeNull();
    expect(nyxPlayBtn).toBeNull();
  });

  it("开启播放器时直接渲染两个控制按钮", () => {
    const { container } = render(() => <FloatingToolbar hasNyxPlayer />);

    const nyxShowBtn = container.querySelector("#nyx-show-btn");
    const nyxPlayBtn = container.querySelector("#nyx-play-btn");
    expect(nyxShowBtn).not.toBeNull();
    expect(nyxPlayBtn).not.toBeNull();
  });

  it("renders comment button when comments container is present", () => {
    const commentsDiv = document.createElement("div");
    commentsDiv.id = "comments";
    document.body.appendChild(commentsDiv);

    const { container } = render(() => <FloatingToolbar />);
    const commentBtn = container.querySelector('button[aria-label="前往评论区"]');
    expect(commentBtn).not.toBeNull();
  });
});
