const DEFAULT_ALLOWED_ORIGINS = [
  'https://ejeephero.carlosbusuego15.workers.dev',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:5173',
] as const;

const ALLOWED_REQUEST_HEADERS = 'authorization, x-client-info, apikey, content-type';
const DEFAULT_MAX_JSON_BYTES = 8192;
const DEFAULT_BODY_TIMEOUT_MS = 5000;

function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const parsed: string[] = [];
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim().replace(/\/+$/, '');
    if (!trimmed || trimmed === '*') continue;
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        parsed.push(url.origin);
      }
    } catch {
      // Ignore malformed origin entries from environment configuration.
    }
  }
  return parsed;
}

function readEnvAllowedOrigins(): string[] {
  const denoGlobal = (globalThis as { Deno?: { env?: { get?: (key: string) => string | undefined } } }).Deno;
  const raw = typeof denoGlobal?.env?.get === 'function' ? denoGlobal.env.get('ALLOWED_ORIGINS') : undefined;
  return parseAllowedOrigins(raw);
}

export const ALLOWED_ORIGINS: readonly string[] = Object.freeze(
  Array.from(new Set([...DEFAULT_ALLOWED_ORIGINS, ...readEnvAllowedOrigins()])),
);

function getAllowedOrigin(req: Request): string | null {
  const origin = req.headers.get('Origin');
  if (!origin) return null;
  const normalized = origin.trim();
  return ALLOWED_ORIGINS.includes(normalized) ? normalized : null;
}

export function getCorsHeaders(req: Request, methods = 'POST, OPTIONS'): Record<string, string> {
  const headers: Record<string, string> = {
    Vary: 'Origin',
  };
  const allowedOrigin = getAllowedOrigin(req);
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Methods'] = methods;
    headers['Access-Control-Allow-Headers'] = ALLOWED_REQUEST_HEADERS;
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

export function getSecurityHeaders(req: Request, methods = 'POST, OPTIONS'): Record<string, string> {
  return {
    ...getCorsHeaders(req, methods),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  };
}

export function handleCorsPreflight(req: Request, methods = 'POST, OPTIONS'): Response {
  const rawOrigin = req.headers.get('Origin');
  const headers = getSecurityHeaders(req, methods);
  if (rawOrigin && !getAllowedOrigin(req)) {
    return new Response(null, { status: 403, headers });
  }
  return new Response(null, { status: 204, headers });
}

export function secureJsonResponse(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
  methods = 'POST, OPTIONS',
): Response {
  const headers = new Headers(getSecurityHeaders(req, methods));
  headers.set('Content-Type', 'application/json; charset=utf-8');
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      if (key.toLowerCase() === 'vary') {
        const existing = headers.get('Vary') ?? '';
        const parts = new Set(
          `${existing},${value}`
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean),
        );
        headers.set('Vary', Array.from(parts).join(', '));
      } else {
        headers.set(key, value);
      }
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export async function readBoundedJson<T = Record<string, unknown>>(
  req: Request,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<{ ok: true; data: T } | { ok: false; status: 400 | 413; error: string }> {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? Math.floor(maxBytes) : DEFAULT_MAX_JSON_BYTES;
  const contentLengthHeader = req.headers.get('Content-Length');
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader.trim())) {
    const declaredLength = Number(contentLengthHeader.trim());
    if (Number.isFinite(declaredLength) && declaredLength > limit) {
      void req.body?.cancel().catch(() => {});
      return { ok: false, status: 413, error: 'Request body too large.' };
    }
  }

  if (!req.body) {
    return { ok: false, status: 400, error: 'Request body is required.' };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const signal = AbortSignal.timeout(DEFAULT_BODY_TIMEOUT_MS);
  const cancel = () => {
    void reader.cancel().catch(() => {});
  };
  signal.addEventListener('abort', cancel, { once: true });

  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        cancel();
        return { ok: false, status: 413, error: 'Request body too large.' };
      }
      chunks.push(value);
    }
    signal.throwIfAborted();
  } catch {
    return { ok: false, status: 400, error: 'Could not read request body.' };
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }

  if (total === 0) {
    return { ok: false, status: 400, error: 'Invalid JSON body.' };
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, status: 400, error: 'Invalid UTF-8 body.' };
  }

  if (!text.trim()) {
    return { ok: false, status: 400, error: 'Invalid JSON body.' };
  }

  try {
    const data = JSON.parse(text) as T;
    return { ok: true, data };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body.' };
  }
}
