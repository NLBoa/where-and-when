/** The one way that pages ask the server for something over HTTP. */
export const UNREACHABLE = 'Can’t reach the game. Check that this device is on the home Wi-Fi, then try again.';

/** Fetches JSON. Every failure is an Error whose message can be shown as it is. */
export async function ask<T>(url: string, init: RequestInit = {}, seconds = 15): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), seconds * 1000);
  init.signal?.addEventListener('abort', () => stop.abort());
  try {
    const r = await fetch(url, { ...init, signal: stop.signal }).catch(() => {
      throw new Error(UNREACHABLE);
    });
    const body = (await r.json().catch(() => null)) as (T & { message?: string }) | null;
    if (!r.ok || !body) throw new Error(body?.message ?? 'That didn’t work. Try again.');
    return body;
  } finally {
    clearTimeout(timer);
  }
}
