/** 将正文渲染输出中的裸 <table> 包裹在 .table-container 内，兼顾 100% 铺满与宽表横向滚动 */
export function wrapRenderedTables(html: string): string {
  if (!html.includes("<table")) {
    return html;
  }

  return html.replace(
    /(<div\b[^>]*class="[^"]*\btable-container\b[^"]*"[^>]*>[\s\S]*?<\/div>)|(<table\b[\s\S]*?<\/table>)/gi,
    (match, existingContainer: string | undefined, bareTable: string | undefined) => {
      if (existingContainer) {
        return existingContainer;
      }
      if (bareTable) {
        return `<div class="table-container">${bareTable}</div>`;
      }
      return match;
    },
  );
}
