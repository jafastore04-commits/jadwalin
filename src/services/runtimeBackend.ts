const DEFAULT_REMOTE_API_BASE = 'https://ais-pre-7t4kwbdb4afoxvbi7xgg45-185857777997.asia-east1.run.app';
const envApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() || '';

function resolveEffectiveApiBase(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    // Local dev, AI Studio dev/preview, or same-origin Express deployment should always use same-origin
    if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.run.app')) {
      return '';
    }
  }
  return (envApiBase || DEFAULT_REMOTE_API_BASE).replace(/\/+$/, '');
}

const normalizedApiBase = resolveEffectiveApiBase();

let cachedBackendState: boolean | null = null;
let probePromise: Promise<boolean> | null = null;

export function getApiBaseUrl(): string {
  return normalizedApiBase;
}

export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return normalizedApiBase ? `${normalizedApiBase}${cleanPath}` : cleanPath;
}

export function buildWsUrl(token: string): string | null {
  if (typeof window === 'undefined') return null;

  if (normalizedApiBase) {
    try {
      const target = new URL(normalizedApiBase);
      const protocol = target.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${target.host}/ws?token=${encodeURIComponent(token)}`;
    } catch {
      return null;
    }
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
}

export async function detectBackendAvailability(forceRefresh = false): Promise<boolean> {
  if (!forceRefresh && cachedBackendState !== null) {
    return cachedBackendState;
  }
  if (!forceRefresh && probePromise) {
    return probePromise;
  }

  probePromise = (async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(buildApiUrl('/api/health'), {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) {
        cachedBackendState = false;
        return false;
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        cachedBackendState = false;
        return false;
      }
      const data = (await res.json()) as { ok?: boolean };
      cachedBackendState = Boolean(data?.ok);
      return cachedBackendState;
    } catch {
      cachedBackendState = false;
      return false;
    } finally {
      window.clearTimeout(timer);
      probePromise = null;
    }
  })();

  return probePromise;
}
