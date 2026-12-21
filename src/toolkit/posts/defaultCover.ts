/** 同一文章在列表和导航使用同一张默认封面，避免每次构建重新抽取。 */
export function defaultCover<T>(slug: string, covers: readonly T[]): T {
  if (!covers.length) throw new Error("未配置默认封面");
  let hash = 0;
  for (const char of slug) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) >>> 0;
  return covers[hash % covers.length];
}
