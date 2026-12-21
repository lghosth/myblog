import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

await test("预览无副作用，正式发布只处理图片节点和指定文件", (t) => {
  const home = mkdtempSync(join(tmpdir(), "blog-images-test-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env = {
    HOME: home,
    PATH: process.env.PATH,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_ALLOW_PROTOCOL: "file",
  };
  const repo = join(home, "blog/media/blog-images");
  const file = join(home, "test.mdx");
  const source = [
    "---",
    "title: './a.svg'",
    "---",
    "正文 ./a.svg",
    "`![代码](./a.svg)`",
    "~~~",
    "![代码](./a.svg)",
    "~~~",
    '中文🦊 ![图](./a.svg#icon "题")',
    '<img data-src="./a.svg" src="./a.svg" />',
    "![图](./a.svg)",
  ].join("\r\n");
  writeFileSync(file, source);
  writeFileSync(join(home, "a.svg"), "<svg/>");
  const run = (...flags) =>
    execFileSync(
      process.execPath,
      ["--experimental-strip-types", "scripts/publish-images.ts", "demo", file, ...flags],
      { env, encoding: "utf8", stdio: "pipe" },
    );
  const preview = run();
  assert.equal(run("--dry-run"), preview);
  assert.equal(existsSync(repo), false);
  assert.equal(readFileSync(file, "utf8"), source);
  const url = preview.match(
    /https:\/\/img\.charolron\.top\/images\/posts\/demo\/a-\w{8}\.svg/,
  )?.[0];
  assert.ok(url);
  mkdirSync(repo, { recursive: true });
  const git = (...args) =>
    execFileSync("git", args, { cwd: repo, env, encoding: "utf8", stdio: "pipe" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@localhost");
  git("commit", "--allow-empty", "-m", "initial");
  git("init", "--bare", join(home, "remote"));
  git("remote", "add", "origin", join(home, "remote"));
  git("push", "origin", "main");
  writeFileSync(join(repo, "unrelated"), "keep");
  git("add", "unrelated");
  assert.throws(() => run("--write"), /图床需要/);
  assert.equal(git("diff", "--cached", "--name-only"), "unrelated");
  git("restore", "--staged", "unrelated");
  rmSync(join(repo, "unrelated"));
  run("--write");
  assert.equal(git("show", "--format=", "--name-only", "HEAD"), new URL(url).pathname.slice(1));
  assert.equal(
    readFileSync(file, "utf8"),
    source
      .replace("](./a.svg#", "](" + url + "#")
      .replace(' src="./a.svg"', ' src="' + url + '"')
      .replace(/\]\(\.\/a.svg\)$/, "](" + url + ")"),
  );
});
