#!/usr/bin/env -S pnpm node
import { markdownToMdast, mdxToMdast, type MdastNode } from "satteri";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const IMAGE_REPO = path.join(homedir(), "blog/media/blog-images");
const IMAGE_BASE_URL = "https://img.charolron.top";
const POST_IMAGE_ROOT = "images/posts";
const WEBP_QUALITY = 82;
const WEBP_MAX_WIDTH = 1920;
const CONVERTIBLE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);
const PASSTHROUGH_EXTENSIONS = new Set([".svg", ".gif", ".avif"]);
const SUPPORTED_EXTENSIONS = new Set([...CONVERTIBLE_EXTENSIONS, ...PASSTHROUGH_EXTENSIONS]);

interface PublishOptions {
  slug: string;
  mdxFile: string;
  write: boolean;
}

interface ImageReference {
  rawPath: string;
  absolutePath: string;
  offsets: number[];
}

interface PublishedImage {
  sourcePath: string;
  outputPath: string;
  url: string;
}

function printUsage(): never {
  console.error(`Usage:
  pnpm run images:publish <post-slug> <mdx-file> [--dry-run | --write]

Example:
  pnpm run images:publish ai-coding-workflow-terminal-tmux src/posts/ai-coding-workflow-terminal-tmux.mdx --write`);
  process.exit(1);
}

function parseArgs(argv: string[]): PublishOptions {
  const positional = argv.filter((arg) => !arg.startsWith("--"));
  const write = argv.includes("--write");

  if (
    positional.length !== 2 ||
    argv.some((arg) => arg.startsWith("--") && arg !== "--write" && arg !== "--dry-run") ||
    (write && argv.includes("--dry-run"))
  ) {
    printUsage();
  }

  const [slug, mdxFile] = positional;
  if (!/^[a-z0-9][a-z0-9-_/]*$/i.test(slug)) {
    throw new Error(`Invalid post slug: ${slug}`);
  }

  return {
    slug: slug.replace(/^\/+|\/+$/g, ""),
    mdxFile: path.resolve(mdxFile),
    write,
  };
}

function isRemoteOrRootPath(value: string): boolean {
  return (
    /^(https?:)?\/\//i.test(value) ||
    value.startsWith("/") ||
    value.startsWith("#") ||
    value.startsWith("data:")
  );
}

function normalizeReferencePath(value: string): string {
  return decodeURI(value.split(/[?#]/, 1)[0] ?? value).trim();
}

function collectImageReferences(content: string, mdxFile: string): ImageReference[] {
  const refs = new Map<string, ImageReference>();
  const baseDir = path.dirname(mdxFile);
  // 根据语法树定位图片，跳过前置元数据、代码示例和普通文本。
  const prefix =
    content.match(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/)?.[0].length ?? 0;
  const parse = mdxFile.endsWith(".mdx") ? mdxToMdast : markdownToMdast;
  const root = parse(content.slice(prefix));

  function add(value: string, offset: number) {
    const rawPath = value.split(/[?#]/, 1)[0];
    if (!rawPath || isRemoteOrRootPath(rawPath)) return;
    const absolutePath = path.resolve(baseDir, normalizeReferencePath(rawPath));
    if (!SUPPORTED_EXTENSIONS.has(path.extname(absolutePath).toLowerCase())) return;
    const ref = refs.get(rawPath) ?? { rawPath, absolutePath, offsets: [] };
    ref.offsets.push(offset);
    refs.set(rawPath, ref);
  }

  function visit(node: MdastNode) {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start != null && end != null) {
      const offset = prefix + start;
      const source = content.slice(offset, prefix + end);
      if (node.type === "image") {
        const match = /\]\(\s*<?([^\s>]+?)(?:>?\s+["'(][\s\S]*)?\s*>?\)$/d.exec(source);
        const index = match?.indices?.[1]?.[0];
        if (match && index != null && match[1] === node.url) add(match[1], offset + index);
      } else if (
        node.type === "html" ||
        ((node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") &&
          node.name === "img")
      ) {
        const tag = /^<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(source)?.[0];
        // 只识别静态 src 属性，避免误改 data-src 或其他属性里的文字。
        if (tag)
          for (const attr of tag.matchAll(/"[^"]*"|'[^']*'|\ssrc\s*=\s*(["'])(.*?)\1/dgi)) {
            const index = attr.indices?.[2]?.[0];
            if (index != null) add(attr[2], offset + index);
          }
      }
    }
    if ("children" in node) node.children.forEach(visit);
  }
  visit(root);
  return [...refs.values()];
}

function slugifyFileName(input: string): string {
  const parsed = path.parse(input);
  const asciiName = parsed.name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return asciiName || "image";
}

async function shortHash(filePath: string): Promise<string> {
  const file = await readFile(filePath);
  return createHash("sha256").update(file).digest("hex").slice(0, 8);
}

async function ensureImageFile(filePath: string): Promise<void> {
  const fileStat = await stat(filePath).catch(() => undefined);
  if (!fileStat?.isFile()) {
    throw new Error(`Image file not found: ${filePath}`);
  }
}

async function importSharp() {
  try {
    const mod = await import("sharp");
    return mod.default;
  } catch (error) {
    throw new Error(
      `sharp is required to convert raster images to webp: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

async function planImage(reference: ImageReference, slug: string): Promise<PublishedImage> {
  await ensureImageFile(reference.absolutePath);

  const sourceExt = path.extname(reference.absolutePath).toLowerCase();
  const hash = await shortHash(reference.absolutePath);
  const safeBaseName = `${slugifyFileName(path.basename(reference.absolutePath))}-${hash}`;
  const outputExt = CONVERTIBLE_EXTENSIONS.has(sourceExt) ? ".webp" : sourceExt;
  const outputFileName = `${safeBaseName}${outputExt}`;
  const relativeOutputPath = path.posix.join(POST_IMAGE_ROOT, slug, outputFileName);
  const outputPath = path.join(IMAGE_REPO, ...relativeOutputPath.split("/"));

  return {
    sourcePath: reference.rawPath,
    outputPath,
    url: `${IMAGE_BASE_URL.replace(/\/+$/g, "")}/${relativeOutputPath}`,
  };
}

async function writeImage(reference: ImageReference, { outputPath }: PublishedImage) {
  const sourceExt = path.extname(reference.absolutePath).toLowerCase();
  await mkdir(path.dirname(outputPath), { recursive: true });

  if (CONVERTIBLE_EXTENSIONS.has(sourceExt)) {
    const sharp = await importSharp();
    await sharp(reference.absolutePath)
      .rotate()
      .resize({ width: WEBP_MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toFile(outputPath);
  } else {
    await copyFile(reference.absolutePath, outputPath);
  }
}

function replaceReferences(content: string, refs: ImageReference[], images: PublishedImage[]) {
  const edits = refs.flatMap((ref, i) =>
    ref.offsets.map((start) => ({ start, end: start + ref.rawPath.length, url: images[i].url })),
  );
  for (const { start, end, url } of edits.toSorted((a, b) => b.start - a.start)) {
    content = content.slice(0, start) + url + content.slice(end);
  }
  return content;
}

async function runGit(args: string[]): Promise<string> {
  const child = spawn("git", args, {
    cwd: IMAGE_REPO,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const [stdout, stderr, exitCode] = await new Promise<[string, string, number | null]>(
    (resolve, reject) => {
      let out = "";
      let err = "";
      child.stdout.on("data", (chunk) => (out += chunk));
      child.stderr.on("data", (chunk) => (err += chunk));
      child.on("error", reject);
      child.on("close", (code) => resolve([out, err, code]));
    },
  );

  if (exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed\n${stderr || stdout}`);
  }

  return stdout.trim();
}

async function prepareImageRepo() {
  if (
    (await runGit(["branch", "--show-current"])) !== "main" ||
    (await runGit(["status", "--porcelain"]))
  ) {
    throw new Error("图床需要位于干净的 main 分支，请先处理已有改动。");
  }
  await runGit(["fetch", "origin", "main"]);
  if ((await runGit(["rev-list", "--count", "FETCH_HEAD..HEAD"])) !== "0") {
    throw new Error("图床存在尚未推送的提交，请先确认。");
  }
  await runGit(["merge", "--ff-only", "FETCH_HEAD"]);
}

async function publishGitChanges(slug: string, images: PublishedImage[]) {
  const files = [...new Set(images.map((image) => path.relative(IMAGE_REPO, image.outputPath)))];
  await runGit(["add", "--", ...files]);
  if (!(await runGit(["diff", "--cached", "--name-only", "--", ...files]))) return;
  await runGit(["commit", "--only", "-m", "add images for " + slug, "--", ...files]);
  await runGit(["push", "origin", "HEAD:main"]);
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const content = await readFile(options.mdxFile, "utf8");
  const references = collectImageReferences(content, options.mdxFile);

  if (references.length === 0) {
    console.log("No local image references found.");
    return;
  }

  const publishedImages = await Promise.all(references.map((ref) => planImage(ref, options.slug)));
  if (options.write) {
    await prepareImageRepo();
    for (const [i, ref] of references.entries()) {
      // 顺序转换，限制大图并发内存。
      // oxlint-disable-next-line no-await-in-loop
      await writeImage(ref, publishedImages[i]);
    }
    await publishGitChanges(options.slug, publishedImages);
    if ((await readFile(options.mdxFile, "utf8")) !== content)
      throw new Error("文章已修改，取消回写。");
    await writeFile(options.mdxFile, replaceReferences(content, references, publishedImages));
  }
  console.log(options.write ? "Published images:" : "Dry run:");
  for (const image of publishedImages) {
    console.log(`${image.sourcePath}\n  -> ${image.url}`);
  }

  if (options.write) {
    console.log(`\nUpdated references in ${options.mdxFile}`);
  } else {
    console.log(
      "\nRun again with --write to publish images and replace local references in the MDX file.",
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
