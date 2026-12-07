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

const REVERSE_RATE_WINDOW_MS = 60_000;
const REVERSE_RATE_MAX_REQUESTS = 30;
const reverseRateBuckets = new Map<string, number[]>();

function getClientIp(req: VercelRequestLike): string {
  const fwd = req.headers?.['x-forwarded-for'] ?? req.headers?.['x-real-ip'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  return (String(raw || '').split(',')[0] || 'unknown').trim().slice(0, 80);
}

function isReverseRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - REVERSE_RATE_WINDOW_MS;
  const recent = (reverseRateBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= REVERSE_RATE_MAX_REQUESTS) {
    reverseRateBuckets.set(ip, recent);
    return true;
  }
  recent.push(now);
  reverseRateBuckets.set(ip, recent);
  if (reverseRateBuckets.size > 1000) {
    for (const [k, list] of reverseRateBuckets.entries()) {
      if (list.every((ts) => ts <= cutoff)) reverseRateBuckets.delete(k);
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

function buildFormattedAddress(parts: Array<string | undefined | null>): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = normalizeCleanField(part);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.join(', ');
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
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

async function verifyPincodeCrossCheck(pincode: string): Promise<{
  found: boolean;
  unreachable?: boolean;
  locality?: string;
  district?: string;
  state?: string;
  postOffices?: string[];
  suggestions?: PincodeSuggestion[];
}> {
  try {
    const raw = (await fetchJsonWithTimeout(
      `https://api.postalpincode.in/pincode/${pincode}`,
      6000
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
    const offices = Array.isArray(entry?.PostOffice) ? entry.PostOffice : [];
    if (entry?.Status === 'Success' && offices.length > 0) {
      const suggestions: PincodeSuggestion[] = [];
      const seen = new Set<string>();
      for (const po of offices) {
        const name = normalizeCleanField(po.Name);
        const state = normalizeCleanField(po.State);
        const district =
          normalizeCleanField(po.District) || normalizeCleanField(po.Division);
        const block = normalizeCleanField(po.Block);
        if (!name || !state) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        suggestions.push({
          postOffice: name,
          locality: name,
          ...(block && block.toLowerCase() !== name.toLowerCase() ? { block } : {}),
          district,
          state,
          pincode,
          branchType: normalizeCleanField(po.BranchType) || undefined,
          deliveryStatus: normalizeCleanField(po.DeliveryStatus) || undefined,
        });
      }
      if (suggestions.length > 0) {
        return {
          found: true,
          locality: suggestions[0].locality,
          district: suggestions[0].district,
          state: suggestions[0].state,
          postOffices: suggestions.map((s) => s.postOffice),
          suggestions,
        };
      }
    }
    if (entry?.Status === 'Error' || entry?.Status === '404') {
      return { found: false };
    }
  } catch {
    // Try secondary Zippopotam verification
    try {
      const zippo = (await fetchJsonWithTimeout(
        `https://api.zippopotam.us/IN/${pincode}`,
        4500
      )) as {
        places?: Array<{ 'place name'?: string; state?: string }>;
      };
      const places = Array.isArray(zippo?.places) ? zippo.places : [];
      if (places.length > 0) {
        const first = places[0];
        const locality = normalizeCleanField(first['place name']);
        const state = normalizeCleanField(first.state);
        if (locality && state) {
          return {
            found: true,
            locality,
            district: '',
            state,
            postOffices: places
              .map((p) => normalizeCleanField(p['place name']))
              .filter(Boolean),
          };
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'HTTP 404') {
        return { found: false };
      }
    }
    return { found: false, unreachable: true };
  }
  return { found: false };
}

function getQueryValue(req: VercelRequestLike, key: string): string {
  const fromQuery = req.query?.[key];
  if (typeof fromQuery === 'string') return fromQuery;
  if (Array.isArray(fromQuery) && typeof fromQuery[0] === 'string') return fromQuery[0];
  try {
    const parsed = new URL(req.url || '', 'https://giftkarts.vercel.app');
    return parsed.searchParams.get(key) || '';
  } catch {
    return '';
  }
}

export default async function handler(
  req: VercelRequestLike,
  res: VercelResponseLike
): Promise<void> {
  if (req.method && req.method !== 'GET') {
    sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' });
    return;
  }

  if (isReverseRateLimited(getClientIp(req))) {
    res.setHeader('Retry-After', '60');
    sendJson(res, 429, {
      code: 'RATE_LIMITED',
      error: 'Too many location requests. Please wait a moment and try again.',
    });
    return;
  }

  const lat = Number(getQueryValue(req, 'lat'));
  const lon = Number(getQueryValue(req, 'lon'));
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    sendJson(res, 400, {
      code: 'INVALID_COORDS',
      error: 'Valid GPS coordinates are required.',
    });
    return;
  }

  const MAX_ALLOWED_DISTANCE_METERS = 8000;
  let candidate: {
    locality: string;
    district: string;
    state: string;
    pincode: string;
    formattedAddress: string;
    distanceMeters: number;
  } | null = null;

  let addressOnlyCandidate: {
    locality: string;
    district: string;
    state: string;
    formattedAddress: string;
    distanceMeters: number;
  } | null = null;

  // 1. Primary Open-Data Reverse Geocoder: OpenStreetMap Nominatim (zoom=18)
  try {
    const nom = (await fetchJsonWithTimeout(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(lat)
      )}&lon=${encodeURIComponent(String(lon))}&zoom=18&addressdetails=1&accept-language=en`,
      7000
    )) as {
      lat?: string;
      lon?: string;
      address?: {
        road?: string;
        neighbourhood?: string;
        suburb?: string;
        village?: string;
        hamlet?: string;
        town?: string;
        city_district?: string;
        city?: string;
        county?: string;
        state_district?: string;
        state?: string;
        postcode?: string;
      };
    };

    const addr = nom?.address ?? {};
    const resLat = Number(nom?.lat);
    const resLon = Number(nom?.lon);
    const dist =
      Number.isFinite(resLat) && Number.isFinite(resLon)
        ? haversineMeters(lat, lon, resLat, resLon)
        : 0;
    const postcodeRaw = String(addr.postcode || '').replace(/\D/g, '').trim();
    const locality = normalizeCleanField(
      addr.village ||
        addr.hamlet ||
        addr.suburb ||
        addr.neighbourhood ||
        addr.town ||
        addr.city_district ||
        addr.city ||
        ''
    );
    const district = normalizeCleanField(addr.state_district || addr.county || addr.city || '');
    const state = normalizeCleanField(addr.state || '');
    const formatted = buildFormattedAddress([
      addr.road,
      locality,
      addr.county,
      district,
      state,
    ]);

    if (dist <= MAX_ALLOWED_DISTANCE_METERS && state) {
      if (locality && !addressOnlyCandidate) {
        addressOnlyCandidate = {
          locality,
          district,
          state,
          formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
          distanceMeters: Math.round(dist),
        };
      }
      if (/^[1-9]\d{5}$/.test(postcodeRaw)) {
        candidate = {
          locality,
          district,
          state,
          pincode: postcodeRaw,
          formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
          distanceMeters: Math.round(dist),
        };
      }
    }
  } catch {
    // Fall through to Photon
  }

  // 2. Secondary Reverse Geocoder: Photon (Komoot)
  if (!candidate) {
    try {
      const photon = (await fetchJsonWithTimeout(
        `https://photon.komoot.io/reverse?lat=${encodeURIComponent(
          String(lat)
        )}&lon=${encodeURIComponent(String(lon))}&lang=en`,
        6500
      )) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            name?: string;
            street?: string;
            locality?: string;
            district?: string;
            city?: string;
            county?: string;
            state?: string;
            postcode?: string;
          };
        }>;
      };

      const features = Array.isArray(photon?.features) ? photon.features : [];
      for (const feat of features) {
        const props = feat.properties ?? {};
        const coords = feat.geometry?.coordinates;
        const dist =
          Array.isArray(coords) && coords.length === 2
            ? haversineMeters(lat, lon, Number(coords[1]), Number(coords[0]))
            : 0;
        const postcodeRaw = String(props.postcode || '').replace(/\D/g, '').trim();
        const locality = normalizeCleanField(
          props.locality || props.district || props.name || props.city || ''
        );
        const district = normalizeCleanField(props.county || props.city || '');
        const state = normalizeCleanField(props.state || '');
        const formatted = buildFormattedAddress([props.street, locality, district, state]);

        if (dist <= MAX_ALLOWED_DISTANCE_METERS && state) {
          if (locality && !addressOnlyCandidate) {
            addressOnlyCandidate = {
              locality,
              district,
              state,
              formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
              distanceMeters: Math.round(dist),
            };
          }
          if (/^[1-9]\d{5}$/.test(postcodeRaw)) {
            candidate = {
              locality,
              district,
              state,
              pincode: postcodeRaw,
              formattedAddress: formatted || buildFormattedAddress([locality, district, state]),
              distanceMeters: Math.round(dist),
            };
            break;
          }
        }
      }
    } catch {
      // Never guess PIN from coordinates
    }
  }

  const sendAddressOnly = (addrOnly: NonNullable<typeof addressOnlyCandidate>) => {
    sendJson(
      res,
      200,
      {
        locality: addrOnly.locality,
        district: addrOnly.district,
        state: addrOnly.state,
        pincode: '',
        formattedAddress: addrOnly.formattedAddress,
        country: 'India',
        latitude: lat,
        longitude: lon,
        distanceMeters: addrOnly.distanceMeters,
        verified: true,
        needsPincode: true,
      },
      'public, s-maxage=600'
    );
  };

  if (!candidate) {
    if (addressOnlyCandidate) {
      sendAddressOnly(addressOnlyCandidate);
      return;
    }
    sendJson(res, 422, {
      code: 'REVERSE_GEOCODE_FAILED',
      error:
        'Could not verify an exact nearby locality from your GPS coordinates. Please enter your 6-digit PIN code manually.',
    });
    return;
  }

  const pinCheck = await verifyPincodeCrossCheck(candidate.pincode);
  if (pinCheck.found && pinCheck.state) {
    const geoState = candidate.state.toLowerCase();
    const postState = pinCheck.state.toLowerCase();
    if (
      geoState &&
      postState &&
      !geoState.includes(postState) &&
      !postState.includes(geoState)
    ) {
      if (addressOnlyCandidate) {
        sendAddressOnly(addressOnlyCandidate);
        return;
      }
      sendJson(res, 422, {
        code: 'LOCATION_MISMATCH',
        error:
          'Detected PIN code did not match your GPS region. Please enter your 6-digit PIN code manually.',
      });
      return;
    }

    const matchedOffice = candidate.locality
      ? (pinCheck.postOffices ?? []).find(
          (po) => po.toLowerCase() === candidate!.locality.toLowerCase()
        )
      : undefined;
    const finalLocality = matchedOffice || candidate.locality || pinCheck.locality || '';
    const finalDistrict = pinCheck.district || candidate.district;
    const finalState = pinCheck.state || candidate.state;

    sendJson(
      res,
      200,
      {
        locality: finalLocality,
        district: finalDistrict,
        state: finalState,
        pincode: candidate.pincode,
        formattedAddress:
          candidate.formattedAddress ||
          buildFormattedAddress([finalLocality, finalDistrict, finalState]),
        country: 'India',
        latitude: lat,
        longitude: lon,
        distanceMeters: candidate.distanceMeters,
        verified: true,
        needsPincode: false,
        suggestions: pinCheck.suggestions,
      },
      'public, s-maxage=900'
    );
    return;
  }

  if (!pinCheck.found && !pinCheck.unreachable) {
    if (addressOnlyCandidate) {
      sendAddressOnly(addressOnlyCandidate);
      return;
    }
    sendJson(res, 422, {
      code: 'PIN_NOT_FOUND',
      error:
        'GPS returned an unverified PIN code. Please enter your 6-digit delivery PIN code manually.',
    });
    return;
  }

  if (!candidate.locality) {
    sendJson(res, 422, {
      code: 'REVERSE_GEOCODE_FAILED',
      error:
        'Could not verify your exact locality name from GPS. Please enter your 6-digit PIN code manually.',
    });
    return;
  }

  sendJson(
    res,
    200,
    {
      locality: candidate.locality,
      district: candidate.district,
      state: candidate.state,
      pincode: candidate.pincode,
      formattedAddress:
        candidate.formattedAddress ||
        buildFormattedAddress([candidate.locality, candidate.district, candidate.state]),
      country: 'India',
      latitude: lat,
      longitude: lon,
      distanceMeters: candidate.distanceMeters,
      verified: true,
      needsPincode: false,
    },
    'public, s-maxage=600'
  );
}
