import { describe, expect, it } from "vitest";
import { wrapRenderedTables } from "./wrapRenderedTables";

describe("wrapRenderedTables", () => {
  it("wraps bare markdown tables in .table-container", () => {
    const html =
      "<p>Intro</p><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>";
    expect(wrapRenderedTables(html)).toBe(
      '<p>Intro</p><div class="table-container"><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>',
    );
  });

  it("does not double-wrap tables already inside .table-container", () => {
    const html = '<div class="table-container"><table><tr><td>1</td></tr></table></div>';
    expect(wrapRenderedTables(html)).toBe(html);
  });
});
