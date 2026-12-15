/**
 * Server-side helpers for the mock API (route handlers only).
 * Every response waits 300–600 ms to feel like a real backend.
 */
export const LATENCY_MIN = 300;
export const LATENCY_MAX = 600;

export function delay(min = LATENCY_MIN, max = LATENCY_MAX) {
  const ms = Math.round(min + Math.random() * (max - min));
  return new Promise((r) => setTimeout(r, ms));
}

export async function ok<T>(data: T, init?: ResponseInit) {
  await delay();
  return Response.json(data, { ...init, headers: { "cache-control": "no-store", ...init?.headers } });
}

export async function notFound(message = "غير موجود") {
  await delay();
  return Response.json({ error: message }, { status: 404 });
}
