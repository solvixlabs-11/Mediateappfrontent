/**
 * "Load more" paging for long lists (P1-10): the server returns at most `limit` rows per request
 * (`?limit=&offset=`), newest first; the screen asks for the next page only when the user wants it.
 */
export const LIST_PAGE_SIZE = 50;

/** A full page means there may be more; a short page is the end of the list. */
export function hasMorePages(page: readonly unknown[], pageSize: number = LIST_PAGE_SIZE): boolean {
  return page.length >= pageSize;
}

/**
 * Append the next page. Rows already shown are skipped: if a row was added on the server since the first page,
 * the offsets shift by one and the next page repeats a row, which must not appear twice.
 */
export function appendPage<T extends { id: number }>(shown: readonly T[], next: readonly T[]): T[] {
  const seen = new Set(shown.map((r) => r.id));
  return [...shown, ...next.filter((r) => !seen.has(r.id))];
}

/** Query parameters of the page after the rows already shown. */
export function nextPageParams(shownCount: number, pageSize: number = LIST_PAGE_SIZE): { limit: number; offset: number } {
  return { limit: pageSize, offset: shownCount };
}
