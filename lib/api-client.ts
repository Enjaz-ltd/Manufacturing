/** Browser-side fetch helper for the mock API. */
export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`/api/${path.replace(/^\//, "")}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`API ${path} → ${res.status}`);
  return (await res.json()) as T;
}
