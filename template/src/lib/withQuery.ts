type QueryValue = string | number | boolean | undefined;

export type QueryParams = Readonly<Record<string, QueryValue>>;

// Appends a query string to a path. A value of `undefined` is left out. Returns the path alone when nothing is left.
export function withQuery(path: string, params?: QueryParams): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value !== undefined) {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query === '' ? path : `${path}${path.includes('?') ? '&' : '?'}${query}`;
}
