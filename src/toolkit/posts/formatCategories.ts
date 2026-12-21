import type { Post } from "./types";

export interface Category {
  _id: string;
  name: string;
  parent?: string;
  posts: Post[];
  length: number;
}

interface FormatCategoriesOptions {
  depth?: number;
}

interface CategoryWithChildren extends Category {
  children: CategoryWithChildren[];
}

/**
 * 格式化分类为层级结构
 * @param categories - 所有分类数组
 * @param options
 * @param options.depth - 限制层级深度（默认无限）
 * @returns 分层结构化的分类数组
 */
export function formatCategories(
  categories: Category[],
  options: Partial<FormatCategoriesOptions> = {},
) {
  const { depth = Infinity } = options;
  const categoryMap = new Map<Category["_id"], CategoryWithChildren>();

  categories.forEach((cat) => {
    categoryMap.set(cat._id, {
      ...cat,
      children: [],
      posts: Array.isArray(cat.posts) ? [...cat.posts] : [],
    });
  });

  const roots: CategoryWithChildren[] = [];

  categoryMap.forEach((cat) => {
    if (cat.parent && categoryMap.has(cat.parent)) {
      categoryMap.get(cat.parent)?.children?.push(cat);
    } else {
      roots.push(cat);
    }
  });

  const limitAndSort = (nodes?: CategoryWithChildren[], level = 0): CategoryWithChildren[] => {
    if (!nodes || nodes.length === 0) return [];
    if (level >= depth) return [];

    return nodes
      .toSorted((a, b) => b.length - a.length) // 按 length 降序
      .map((node) => {
        node.children = limitAndSort(node.children, level + 1);
        return node;
      });
  };

  return limitAndSort(roots);
}

/** 和分类详情页一致，每篇文章在路径上的每个分类只统计一次。 */
export function collectCategories(posts: Post[]): Category[] {
  const categories = new Map<string, Category>();
  for (const post of posts) {
    let parent: string | undefined;
    for (const name of new Set(post.data.categories)) {
      const category: Category = categories.get(name) ?? {
        _id: name,
        name,
        parent,
        posts: [],
        length: 0,
      };
      category.posts.push(post);
      category.length = category.posts.length;
      categories.set(name, category);
      parent = name;
    }
  }
  return [...categories.values()];
}
