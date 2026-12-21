import { strict as assert } from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "shokax-fixtures-"));
const options = { cwd: root, env: { ...process.env, BLOG_FIXTURES: "1" } };
const fixtures = [
  "hello-world.md",
  "getting-started.md",
  "encrypted-test.md",
  "image-zoom-test.md",
  "note-mdx-demo.mdx",
  "post-migration-test.md",
  "spoiler-mdx-test.mdx",
  "customizing-theme/customizing-theme.md",
];
const run = (...args) => execFileSync("pnpm", args, { ...options, stdio: "inherit" });
try {
  // 完全独立的内容缓存、依赖、预览服务与 dist，样例永远不写回部署目录。
  for (const file of [
    "scripts/check-site.mjs",
    "src",
    "public",
    "tests",
    "package.json",
    "tsconfig.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "astro.config.mjs",
    "uno.config.ts",
    "playwright.config.ts",
  ]) {
    cpSync(file, join(root, file), { recursive: true });
  }
  for (const fixture of fixtures) {
    const path = join(root, "src/posts", fixture);
    const text = readFileSync(path, "utf8");
    assert.match(text, /^draft: true\r?$/m);
    const metadata =
      fixture === "hello-world.md"
        ? "draft: false\nupdated: 2026-01-10\nverifiedAt: 2026-02-01T03:00:00+08:00"
        : "draft: false";
    writeFileSync(path, text.replace(/^draft: true/m, metadata));
  }
  // 用三个现有样例覆盖中间章节同时出现两个导航链接的布局。
  appendFileSync(
    join(root, "src/content/reading.ts"),
    '\ntopics.push({ slug: "fixture", title: "样例", description: "", ids: ["hello-world", "getting-started", "image-zoom-test"] });\n',
  );
  // 仅在隔离副本中让草稿和加密正文引用系列首篇，验证它们不会成为公开反链。
  for (const fixture of ["encrypted-test.md", "sticky-example.md"]) {
    appendFileSync(
      join(root, "src/posts", fixture),
      "\n\n[PrivateLinkCanary](/posts/ai-coding-workflow-terminal-tmux/)\n",
    );
  }
  for (let i = 1; i <= 10; i++) {
    writeFileSync(
      join(root, "src/moments", "sample-" + i + ".md"),
      "---\ndate: 2024-01-" +
        String(i).padStart(2, "0") +
        "\nimages: ['/favicon.svg']\n---\nSample " +
        i,
    );
  }
  writeFileSync(
    join(root, "src/moments/private.md"),
    "---\ndate: 2099-01-01\ndraft: true\n---\nPrivateMomentCanary",
  );
  run("install", "--frozen-lockfile", "--strict-peer-dependencies", "--prefer-offline");
  const invalid = join(root, "src/posts/invalid-password.md");
  writeFileSync(
    invalid,
    '---\ntitle: invalid\ndate: 2026-01-01\nencrypted: true\npassword: "  "\n---\nInvalidPostCanary',
  );
  const sync = spawnSync("pnpm", ["exec", "astro", "sync"], { ...options, encoding: "utf8" });
  assert.notEqual(sync.status, 0);
  assert.match(sync.stdout + sync.stderr, /加密文章必须设置非空密码/);
  rmSync(invalid);
  run("run", "build");
  run("run", "check:site");
  for (const file of globSync("dist/**/*.{html,xml,md,txt}", { cwd: root })) {
    assert.doesNotMatch(
      readFileSync(join(root, file), "utf8"),
      /PrivateMomentCanary|PrivateLinkCanary|InvalidPostCanary|这是一篇加密文章的测试内容/,
      file,
    );
  }
  run("exec", "playwright", "test", "--workers=3", "--reporter=list", ...process.argv.slice(2));
} finally {
  rmSync(root, { recursive: true, force: true });
}
