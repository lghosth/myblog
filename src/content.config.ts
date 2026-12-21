import { glob } from "astro/loaders";
import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { FOLDER_CATEGORY_TOKEN, withFolderCategories } from "./toolkit/posts/folderCategories";

const posts = defineCollection({
  loader: withFolderCategories(glob({ pattern: "**/*.{md,mdx}", base: "src/posts" })),
  schema: ({ image }) =>
    z
      .object({
        title: z.string(),
        description: z.string().optional(),
        date: z.coerce.date().refine((date) => !Number.isNaN(date.getTime()), {
          message: "Invalid date format",
        }),
        updated: z.coerce.date().optional(),
        // 仅在实际复验文章内容后手动填写，不从修订或构建日期推断。
        verifiedAt: z.coerce.date().optional(),
        tags: z.array(z.string()).nullable().optional(),
        categories: z.preprocess(
          (categories) =>
            categories === FOLDER_CATEGORY_TOKEN ? [FOLDER_CATEGORY_TOKEN] : categories,
          z.array(z.string()).nullable().optional(),
        ),
        draft: z.boolean().optional(),
        cover: z.union([image(), z.string()]).optional(),
        sticky: z.boolean().optional(),
        license: z
          .enum([
            "CC-BY-4.0",
            "CC-BY-SA-4.0",
            "CC-BY-ND-4.0",
            "CC-BY-NC-4.0",
            "CC-BY-NC-SA-4.0",
            "CC-BY-NC-ND-4.0",
            "NOREPRINT",
          ])
          .optional(),
        // 加密相关字段
        encrypted: z.boolean().default(false),
        password: z.string().optional(), // 构建时用于加密，不会输出到前端
        // Frontmatter 物化 AI 字段兼容
        ai_summary: z.string().optional(),
        ai_model: z.string().optional(),
        summary: z.string().optional(),
        readingGuide: z
          .object({
            points: z.array(z.string().min(1)).min(1),
            terms: z.record(z.string(), z.string().min(1)),
            advice: z.string().min(1),
            checklist: z.array(z.string().min(1)).optional(),
          })
          .optional(),
        // 兼容本地预生成的嵌套摘要和相似文章
        ai: z
          .object({
            summary: z
              .object({
                summary: z.string().nullable().optional(),
                model: z.string().nullable().optional(),
                generatedAt: z.string().nullable().optional(),
              })
              .optional(),
            embed: z
              .object({
                present: z.boolean().optional(),
                model: z.string().nullable().optional(),
                generatedAt: z.string().nullable().optional(),
              })
              .optional(),
            similarPosts: z
              .array(
                z.object({
                  slug: z.string(),
                  title: z.string(),
                  score: z.number(),
                  path: z.string().optional(),
                  cover: z.string().optional(),
                  category: z.string().optional(),
                  date: z.string().optional(),
                }),
              )
              .optional(),
          })
          .optional(),
        // 预烘焙相似推荐列表快捷别名
        similarPosts: z
          .array(
            z.object({
              slug: z.string(),
              title: z.string(),
              score: z.number(),
              path: z.string().optional(),
              cover: z.string().optional(),
              category: z.string().optional(),
              date: z.string().optional(),
            }),
          )
          .optional(),
      })
      .refine(({ encrypted, password }) => !encrypted || !!password?.trim(), {
        message: "加密文章必须设置非空密码",
        path: ["password"],
      }),
});

// 动态/说说集合
const moments = defineCollection({
  loader: glob({ pattern: "**/*.{md,mdx}", base: "src/moments" }),
  schema: ({ image }) =>
    z.object({
      date: z.coerce.date().refine((date) => !Number.isNaN(date.getTime()), {
        message: "Invalid date format",
      }),
      draft: z.boolean().optional(),
      images: z.array(z.union([z.string(), image()])).optional(),
    }),
});

export const collections = {
  posts,
  moments,
};
