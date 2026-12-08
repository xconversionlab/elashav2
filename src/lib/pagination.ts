/** PostgREST applies a default row ceiling. Always request a stable ordering
 * with a unique tie-breaker before using this helper. Fail on partial results. */
export async function readAll<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const size = 250;
  const rows: T[] = [];
  for (let start = 0; start < 100_000; start += size) {
    const { data, error } = await fetchPage(start, start + size - 1);
    if (error || !data) return { data: null, error: error ?? { message: 'Incomplete database response.' } };
    rows.push(...data);
    if (data.length < size) return { data: rows, error: null };
  }
  return { data: null, error: { message: 'Result exceeds the reporting safety limit. Narrow your query.' } };
}
