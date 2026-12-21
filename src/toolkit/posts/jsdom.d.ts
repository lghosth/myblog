// 构建期只使用现有 jsdom 的静态片段解析接口。
declare module "jsdom" {
  export const JSDOM: {
    fragment(html: string): DocumentFragment;
  };
}
