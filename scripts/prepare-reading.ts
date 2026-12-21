import { globSync, readFileSync } from "node:fs";
import { parseFrontmatter } from "astro/markdown";
import { slug } from "github-slugger";
import { z } from "astro/zod";
import { prepareReading } from "../src/toolkit/posts/prepareReading";

const fields = z.object({
  title: z.string(),
  date: z.coerce.date(),
  description: z.string().optional(),
  slug: z.string().optional(),
  draft: z.boolean().optional(),
  encrypted: z.boolean().default(false),
  tags: z.array(z.string()).nullish(),
});

// 只向标准输出写候选内容，永不覆盖作者的修订，也不会把未审阅结果放进构建目录。
const posts = globSync("**/*.{md,mdx}", { cwd: "src/posts" })
  .toSorted()
  .flatMap((file) => {
    const filePath = "src/posts/" + file;
    const { frontmatter, content } = parseFrontmatter(readFileSync(filePath, "utf8"));
    if (frontmatter.draft || frontmatter.encrypted) return [];
    const data = fields.parse(frontmatter);
    const id =
      data.slug ||
      file
        .replace(/\.mdx?$/, "")
        .split("/")
        .map((segment) => slug(segment))
        .join("/")
        .replace(/\/index$/, "");
    return { id, data, body: content, filePath };
  });
const result = prepareReading(posts, process.argv[2]);
if (!result.length) throw new Error("没有匹配的公开文章");
console.log(JSON.stringify(result, null, 2));
