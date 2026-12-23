import { appendPage, hasMorePages, LIST_PAGE_SIZE, nextPageParams } from "../paging";

const rows = (...ids: number[]) => ids.map((id) => ({ id }));

describe("paging helpers (P1-10)", () => {
  it("treats a full page as 'maybe more' and a short page as the end", () => {
    expect(hasMorePages(new Array(LIST_PAGE_SIZE).fill(0))).toBe(true);
    expect(hasMorePages(new Array(LIST_PAGE_SIZE - 1).fill(0))).toBe(false);
    expect(hasMorePages([])).toBe(false);
    expect(hasMorePages(rows(1, 2), 2)).toBe(true);
  });

  it("asks for the page after the rows already shown", () => {
    expect(nextPageParams(0)).toEqual({ limit: LIST_PAGE_SIZE, offset: 0 });
    expect(nextPageParams(50)).toEqual({ limit: LIST_PAGE_SIZE, offset: 50 });
    expect(nextPageParams(10, 5)).toEqual({ limit: 5, offset: 10 });
  });

  it("appends the next page in order and drops rows already shown", () => {
    // A new row arrived on the server, so offsets shifted by one and row 3 comes back again.
    expect(appendPage(rows(5, 4, 3), rows(3, 2, 1)).map((r) => r.id)).toEqual([5, 4, 3, 2, 1]);
    expect(appendPage([], rows(1, 2)).map((r) => r.id)).toEqual([1, 2]);
    const shown = rows(1);
    expect(appendPage(shown, [])).toEqual(shown);
    expect(appendPage(shown, [])).not.toBe(shown);
  });
});
