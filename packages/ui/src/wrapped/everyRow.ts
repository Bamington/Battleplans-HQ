/** Supabase never returns more than this many rows at once, whatever is asked. */
const PAGE = 1000;

/** Every row of a query, a page at a time. The query must have a fixed order. */
export async function everyRow<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw error;
    const rows = data as T[];
    all.push(...rows);
    if (rows.length < PAGE) return all;
  }
}
