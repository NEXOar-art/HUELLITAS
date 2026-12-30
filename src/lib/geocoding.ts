// Reverse geocoding helper using OpenStreetMap Nominatim (no API key required).
// Converts GPS coordinates into a human-readable street + house number (altura),
// neighborhood, and city when available, while falling back gracefully to
// coordinates-only in rural fields or open areas without street data.

export interface ResolvedAddress {
  /** Exact address suitable for private owner view & finder's own device (e.g. "Av. Corrientes 1234, Balvanera, Buenos Aires") */
  fullAddress: string;
  /** Broad neighborhood/locality label safe for the public map (no street or door number) */
  publicArea: string;
  /** Street name and house number when available (e.g. "Av. Corrientes 1234") */
  streetLine: string;
  /** True when a street/road was identified */
  hasStreet: boolean;
  /** True when coordinates fall in a rural/open area without street address */
  isRural: boolean;
}

interface NominatimAddress {
  road?: string;
  pedestrian?: string;
  footway?: string;
  path?: string;
  residential?: string;
  house_number?: string;
  neighbourhood?: string;
  suburb?: string;
  quarter?: string;
  city_district?: string;
  hamlet?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  county?: string;
  state?: string;
}

interface NominatimResponse {
  display_name?: string;
  address?: NominatimAddress;
}

const CACHE_STORAGE_KEY = 'huellitas_revgeo_v1';
const MAX_CACHE_ENTRIES = 150;
const REQUEST_TIMEOUT_MS = 6500;

const EMPTY_RESULT: ResolvedAddress = {
  fullAddress: '',
  publicArea: '',
  streetLine: '',
  hasStreet: false,
  isRural: true,
};

const memoryCache = new Map<string, ResolvedAddress>();
const inFlight = new Map<string, Promise<ResolvedAddress>>();
let cacheHydrated = false;

function coordKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

function hydrateCache(): void {
  if (cacheHydrated || typeof window === 'undefined') return;
  cacheHydrated = true;
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, ResolvedAddress>;
    if (parsed && typeof parsed === 'object') {
      Object.entries(parsed).forEach(([k, v]) => {
        if (v && typeof v === 'object' && typeof v.fullAddress === 'string') {
          memoryCache.set(k, v);
        }
      });
    }
  } catch {
    // Ignore storage quota or malformed JSON
  }
}

function persistCache(): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Array.from(memoryCache.entries()).slice(-MAX_CACHE_ENTRIES);
    const obj: Record<string, ResolvedAddress> = {};
    entries.forEach(([k, v]) => {
      obj[k] = v;
    });
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore storage quota errors
  }
}

function uniqueParts(parts: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = (part || '').trim();
    if (!clean) continue;
    const norm = clean.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    out.push(clean);
  }
  return out;
}

function formatNominatimAddress(data: NominatimResponse): ResolvedAddress {
  const addr = data?.address;
  if (!addr) return EMPTY_RESULT;

  const street =
    addr.road ||
    addr.pedestrian ||
    addr.residential ||
    addr.footway ||
    addr.path ||
    '';
  const houseNumber = (addr.house_number || '').trim();
  const streetLine = [street.trim(), houseNumber].filter(Boolean).join(' ').trim();

  const neighborhood =
    addr.neighbourhood ||
    addr.quarter ||
    addr.suburb ||
    addr.city_district ||
    addr.hamlet ||
    '';

  const locality =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.county ||
    '';

  const state = (addr.state || '').trim();

  const publicParts = uniqueParts([
    neighborhood,
    locality,
    !neighborhood && !locality ? state : undefined,
  ]);
  const publicArea = publicParts.join(', ');

  const fullParts = uniqueParts([
    streetLine,
    neighborhood,
    locality,
    !streetLine && !neighborhood ? state : undefined,
  ]);
  const fullAddress = fullParts.join(', ');

  return {
    fullAddress,
    publicArea,
    streetLine,
    hasStreet: Boolean(streetLine),
    isRural: !streetLine,
  };
}

export function getCachedAddress(lat: number, lng: number): ResolvedAddress | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  hydrateCache();
  return memoryCache.get(coordKey(lat, lng)) ?? null;
}

export function formatCoordsAndAddress(
  lat: number,
  lng: number,
  address?: string | null
): string {
  const coords = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
  const clean = (address || '').trim();
  return clean ? `${clean} (${coords})` : coords;
}

/**
 * Resolves GPS coordinates into a street + house number + neighborhood/city label.
 * Returns empty address strings cleanly when coordinates fall in open fields or
 * when geocoding cannot be reached, so coordinates can still be displayed alone.
 */
export async function reverseGeocodeAddress(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<ResolvedAddress> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return EMPTY_RESULT;
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return EMPTY_RESULT;
  }
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) {
    return EMPTY_RESULT;
  }

  hydrateCache();
  const key = coordKey(lat, lng);
  const cached = memoryCache.get(key);
  if (cached) return cached;

  const existingPromise = inFlight.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<ResolvedAddress> => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        window.clearTimeout(timeoutId);
        return EMPTY_RESULT;
      }
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6)
      )}&lon=${encodeURIComponent(lng.toFixed(6))}&zoom=18&addressdetails=1&accept-language=es`;

      const res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });

      if (!res.ok) {
        return EMPTY_RESULT;
      }

      const data = (await res.json()) as NominatimResponse;
      const formatted = formatNominatimAddress(data);
      memoryCache.set(key, formatted);
      persistCache();
      return formatted;
    } catch {
      return EMPTY_RESULT;
    } finally {
      window.clearTimeout(timeoutId);
      if (signal) {
        signal.removeEventListener('abort', onExternalAbort);
      }
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, task);
  return task;
}

/**
 * Checks whether a saved zoneLabel already looks like a real street address
 * (e.g. contains a street number) vs a generic placeholder like "Avistamiento directo".
 */
export function isPlaceholderZoneLabel(label?: string | null): boolean {
  const clean = (label || '').trim().toLowerCase();
  if (!clean) return true;
  return (
    clean === 'avistamiento directo' ||
    clean === 'zona cercana reportada' ||
    clean === 'aviso comunitario' ||
    clean === 'nota de quien la encontró' ||
    clean === 'zona aproximada'
  );
}

export interface GeocodedPlace {
  lat: number;
  lng: number;
  label: string;
  publicArea: string;
}

const forwardCache = new Map<string, GeocodedPlace[]>();

/**
 * Forward geocodes a street address (e.g. "Av. Corrientes 1234, CABA") into exact
 * coordinates using OpenStreetMap Nominatim so PC/indoor users can pinpoint a pet
 * within ±60 m even when browser geolocation only provides coarse IP accuracy.
 */
export async function forwardGeocodeAddress(
  query: string,
  signal?: AbortSignal
): Promise<GeocodedPlace[]> {
  const clean = query.trim();
  if (clean.length < 4) return [];

  const key = clean.toLowerCase();
  const cached = forwardCache.get(key);
  if (cached) return cached;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      window.clearTimeout(timeoutId);
      return [];
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=4&accept-language=es&q=${encodeURIComponent(
      clean
    )}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      lat: string;
      lon: string;
      display_name?: string;
      address?: NominatimAddress;
    }>;

    const results: GeocodedPlace[] = [];
    for (const row of rows) {
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const formatted = formatNominatimAddress({
        display_name: row.display_name,
        address: row.address,
      });
      results.push({
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        label: formatted.fullAddress || row.display_name || clean,
        publicArea: formatted.publicArea || '',
      });
    }

    forwardCache.set(key, results);
    return results;
  } catch {
    return [];
  } finally {
    window.clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
