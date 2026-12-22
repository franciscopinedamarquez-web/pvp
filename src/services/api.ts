// Capa de red con caché en memoria, deduplicación y timeout.
const WC_URL    = process.env.EXPO_PUBLIC_WC_URL    ?? 'https://www.alcalacomics.com/wp-json/wc/v3';
const WC_KEY    = process.env.EXPO_PUBLIC_WC_KEY    ?? '';
const WC_SECRET = process.env.EXPO_PUBLIC_WC_SECRET ?? '';

const BASE = WC_URL.includes('/wp-json') ? WC_URL : `${WC_URL.replace(/\/$/, '')}/wp-json/wc/v3`;

const cache = new Map<string, { t: number; data: any }>();
const inflight = new Map<string, Promise<any>>();

export function buildUrl(path: string, params: Record<string, string> = {}): string {
  const qs = new URLSearchParams({ consumer_key: WC_KEY, consumer_secret: WC_SECRET, ...params });
  return `${BASE}${path}?${qs.toString()}`;
}

interface Opts { ttl?: number; signal?: AbortSignal; timeout?: number }

/** GET JSON. ttl en ms: si hay respuesta reciente se devuelve al instante. */
export async function wcGet<T = any>(path: string, params: Record<string, string> = {}, opts: Opts = {}): Promise<T> {
  const { ttl = 0, signal, timeout = 15000 } = opts;
  const url = buildUrl(path, params);
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < ttl) return hit.data as T;

  let p = inflight.get(url);
  if (!p) {
    p = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeout);
      try {
        const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (ttl > 0) cache.set(url, { t: Date.now(), data });
        return data;
      } finally {
        clearTimeout(timer);
        inflight.delete(url);
      }
    })();
    inflight.set(url, p);
  }
  if (!signal) return p;
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    p!.then(resolve, reject);
  });
}

export function clearCache() { cache.clear(); }
