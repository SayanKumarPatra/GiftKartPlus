interface VercelRequestLike {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
}

interface VercelResponseLike {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
}

const PIN_RATE_WINDOW_MS = 60_000;
const PIN_RATE_MAX_REQUESTS = 45;
const pinRateBuckets = new Map<string, number[]>();

function getClientIp(req: VercelRequestLike): string {
  const fwd = req.headers?.['x-forwarded-for'] ?? req.headers?.['x-real-ip'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  return (String(raw || '').split(',')[0] || 'unknown').trim().slice(0, 80);
}

function isPinRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - PIN_RATE_WINDOW_MS;
  const recent = (pinRateBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= PIN_RATE_MAX_REQUESTS) {
    pinRateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  pinRateBuckets.set(ip, recent);
  if (pinRateBuckets.size > 1000) {
    for (const [k, list] of pinRateBuckets.entries()) {
      if (list.every((ts) => ts <= cutoff)) pinRateBuckets.delete(k);
    }
  }
  return false;
}

interface PincodeSuggestion {
  postOffice: string;
  locality: string;
  block?: string;
  district: string;
  state: string;
  pincode: string;
  branchType?: string;
  deliveryStatus?: string;
}

const VERIFIED_FALLBACK_PINS: Record<
  string,
  { locality: string; district: string; state: string }
> = {
  '721155': { locality: 'Jalchak', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721644': { locality: 'Paramanandapur', district: 'Purba Medinipur', state: 'West Bengal' },
  '721140': { locality: 'Pingla', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721131': { locality: 'Pingla', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721101': { locality: 'Medinipur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721102': { locality: 'Medinipur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721301': { locality: 'Kharagpur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721302': { locality: 'IIT Kharagpur', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721126': { locality: 'Debra', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721146': { locality: 'Ghatal', district: 'Paschim Medinipur', state: 'West Bengal' },
  '721602': { locality: 'Haldia', district: 'Purba Medinipur', state: 'West Bengal' },
  '721636': { locality: 'Tamluk', district: 'Purba Medinipur', state: 'West Bengal' },
  '700001': { locality: 'BBD Bagh', district: 'Kolkata', state: 'West Bengal' },
  '700091': { locality: 'Salt Lake', district: 'North 24 Parganas', state: 'West Bengal' },
  '700156': { locality: 'New Town', district: 'North 24 Parganas', state: 'West Bengal' },
  '711101': { locality: 'Howrah', district: 'Howrah', state: 'West Bengal' },
  '713216': { locality: 'Durgapur', district: 'Paschim Bardhaman', state: 'West Bengal' },
};

function sendJson(
  res: VercelResponseLike,
  statusCode: number,
  body: unknown,
  cacheControl = 'no-store'
): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.end(JSON.stringify(body));
}

function normalizeCleanField(value?: string | null): string {
  const trimmed = String(value || '').trim().replace(/\s+/g, ' ');
  if (!trimmed || trimmed.toUpperCase() === 'NA' || trimmed.toUpperCase() === 'N/A') {
    return '';
  }
  return trimmed;
}

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GiftKartStore/1.0 (+https://giftkarts.vercel.app)',
      },
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function extractPincodeParam(req: VercelRequestLike): string {
  const qPin = req.query?.pincode;
  if (typeof qPin === 'string' && qPin.trim()) {
    return qPin.trim();
  }
  if (Array.isArray(qPin) && typeof qPin[0] === 'string' && qPin[0].trim()) {
    return qPin[0].trim();
  }
  const rawUrl = req.url || '';
  const pathOnly = rawUrl.split('?')[0] || '';
  const segments = pathOnly.split('/').filter(Boolean);
  return decodeURIComponent(segments[segments.length - 1] || '').trim();
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' });
    return;
  }

  if (isPinRateLimited(getClientIp(req))) {
    res.setHeader('Retry-After', '60');
    sendJson(res, 429, {
      code: 'RATE_LIMITED',
      error: 'Too many PIN lookup requests. Please wait a moment and try again.',
    });
    return;
  }

  const pincode = extractPincodeParam(req);
  if (!/^[1-9]\d{5}$/.test(pincode)) {
    sendJson(res, 400, {
      code: 'INVALID_PIN',
      error: 'Please enter a valid 6-digit Indian PIN code.',
    });
    return;
  }

  let primaryNotFound = false;

  // 1. Primary official India Post directory API
  try {
    const raw = (await fetchJsonWithTimeout(
      `https://api.postalpincode.in/pincode/${pincode}`,
      7000
    )) as Array<{
      Status?: string;
      PostOffice?: Array<{
        Name?: string;
        Block?: string;
        District?: string;
        Division?: string;
        State?: string;
        BranchType?: string;
        DeliveryStatus?: string;
      }> | null;
    }>;

    const entry = Array.isArray(raw) ? raw[0] : null;
    const postOffices = Array.isArray(entry?.PostOffice) ? entry.PostOffice : [];

    if (entry?.Status === 'Success' && postOffices.length > 0) {
      const deduped = new Map<string, PincodeSuggestion>();
      for (const po of postOffices) {
        const name = normalizeCleanField(po.Name);
        const district =
          normalizeCleanField(po.District) || normalizeCleanField(po.Division);
        const state = normalizeCleanField(po.State);
        const block = normalizeCleanField(po.Block);
        const branchType = normalizeCleanField(po.BranchType);
        const deliveryStatus = normalizeCleanField(po.DeliveryStatus);
        if (!name || !state) continue;
        const key = name.toLowerCase();
        if (!deduped.has(key)) {
          deduped.set(key, {
            postOffice: name,
            locality: name,
            ...(block && block.toLowerCase() !== name.toLowerCase() ? { block } : {}),
            district,
            state,
            pincode,
            ...(branchType ? { branchType } : {}),
            ...(deliveryStatus ? { deliveryStatus } : {}),
          });
        }
      }

      const score = (s: PincodeSuggestion): number => {
        const isDelivery = s.deliveryStatus === 'Delivery';
        const isMain =
          s.branchType === 'Sub Post Office' || s.branchType === 'Head Post Office';
        if (isDelivery && isMain) return 0;
        if (isDelivery) return 1;
        if (isMain) return 2;
        return 3;
      };

      const suggestions = Array.from(deduped.values()).sort((a, b) => {
        const diff = score(a) - score(b);
        return diff !== 0 ? diff : a.postOffice.localeCompare(b.postOffice);
      });

      if (suggestions.length > 0) {
        const known = VERIFIED_FALLBACK_PINS[pincode];
        const primary =
          (known
            ? suggestions.find(
                (s) => s.postOffice.toLowerCase() === known.locality.toLowerCase()
              )
            : undefined) ?? suggestions[0];

        sendJson(
          res,
          200,
          {
            locality: primary.locality,
            district: primary.district,
            state: primary.state,
            pincode,
            country: 'India',
            postOffices: suggestions.map((s) => s.postOffice),
            suggestions,
          },
          'public, s-maxage=86400, stale-while-revalidate=604800'
        );
        return;
      }
    }

    if (entry?.Status === 'Error' || entry?.Status === '404') {
      primaryNotFound = true;
    }
  } catch {
    // Fall through to secondary real postal API
  }

  // 2. Secondary real postal API (Zippopotam.us on Cloudflare CDN — allowlisted URL only)
  if (!primaryNotFound) {
    try {
      const zippo = (await fetchJsonWithTimeout(
        `https://api.zippopotam.us/IN/${pincode}`,
        5500
      )) as {
        places?: Array<{
          'place name'?: string;
          state?: string;
        }>;
      };

      const places = Array.isArray(zippo?.places) ? zippo.places : [];
      const suggestions: PincodeSuggestion[] = [];
      const seen = new Set<string>();
      for (const place of places) {
        const name = normalizeCleanField(place['place name']);
        const state = normalizeCleanField(place.state);
        if (!name || !state) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        suggestions.push({
          postOffice: name,
          locality: name,
          district: '',
          state,
          pincode,
        });
      }

      if (suggestions.length > 0) {
        sendJson(
          res,
          200,
          {
            locality: suggestions[0].locality,
            district: suggestions[0].district,
            state: suggestions[0].state,
            pincode,
            country: 'India',
            postOffices: suggestions.map((s) => s.postOffice),
            suggestions,
          },
          'public, s-maxage=21600, stale-while-revalidate=86400'
        );
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'HTTP 404') {
        primaryNotFound = true;
      }
    }
  }

  if (primaryNotFound) {
    sendJson(res, 404, {
      code: 'PIN_NOT_FOUND',
      error: 'PIN code not found. Please check the 6-digit Indian PIN code.',
    });
    return;
  }

  // 3. Verified exact fallback ONLY when upstream postal APIs are temporarily unreachable
  const fallback = VERIFIED_FALLBACK_PINS[pincode];
  if (fallback) {
    const suggestion: PincodeSuggestion = {
      postOffice: fallback.locality,
      locality: fallback.locality,
      district: fallback.district,
      state: fallback.state,
      pincode,
    };
    sendJson(res, 200, {
      ...fallback,
      pincode,
      country: 'India',
      postOffices: [fallback.locality],
      suggestions: [suggestion],
    });
    return;
  }

  sendJson(res, 503, {
    code: 'LOOKUP_UNAVAILABLE',
    error: 'PIN code verification service is temporarily unavailable. Please try again.',
  });
}
