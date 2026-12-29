// High-precision GPS sampling utility using progressive watchPosition refinement
// and inverse-variance weighted averaging to eliminate stale cell/Wi-Fi fixes.

export interface HighAccuracyFix {
  lat: number;
  lng: number;
  accuracy: number;
  samplesCount: number;
  timestamp: number;
}

export type HighAccuracyResult =
  | { ok: true; fix: HighAccuracyFix }
  | { ok: false; reason: 'unavailable' | 'denied' | 'timeout' };

export interface HighAccuracyOptions {
  /** Stop early once accuracy reaches this threshold (meters). Default: 12m */
  targetAccuracyMeters?: number;
  /** Maximum refinement window before returning the sharpest fix (ms). Default: 8000ms */
  maxWaitMs?: number;
  /** Called every time a sharper reading arrives */
  onProgress?: (fix: HighAccuracyFix) => void;
  /** Optional AbortSignal to stop watching on unmount */
  signal?: AbortSignal;
}

const EARTH_RADIUS_METERS = 6371000;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export function getAccuracyLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return 'GPS';
  if (meters <= 15) return 'Alta precisión';
  if (meters <= 35) return 'Buena precisión';
  if (meters <= 100) return 'Precisión media';
  return 'Señal aproximada';
}

function isValidCoordinate(lat: number, lng: number, accuracy: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001) return false;
  if (!Number.isFinite(accuracy) || accuracy <= 0) return false;
  return true;
}

function combineRefinedFixes(samples: HighAccuracyFix[]): HighAccuracyFix {
  if (samples.length === 1) {
    const only = samples[0];
    return {
      ...only,
      lat: Number(only.lat.toFixed(6)),
      lng: Number(only.lng.toFixed(6)),
      accuracy: Math.max(1, Math.round(only.accuracy)),
    };
  }

  // Sort by tightest accuracy first
  const sorted = [...samples].sort((a, b) => a.accuracy - b.accuracy);
  const best = sorted[0];

  // Keep only consistent high-quality readings clustered around the sharpest fix
  const accuracyCeiling = Math.max(best.accuracy * 2.2, 35);
  const distanceCeiling = Math.max(best.accuracy * 2.5, 45);
  const cluster = sorted.filter(
    (s) =>
      s.accuracy <= accuracyCeiling &&
      haversineMeters(best.lat, best.lng, s.lat, s.lng) <= distanceCeiling
  );

  if (cluster.length <= 1) {
    return {
      ...best,
      lat: Number(best.lat.toFixed(6)),
      lng: Number(best.lng.toFixed(6)),
      accuracy: Math.max(1, Math.round(best.accuracy)),
      samplesCount: samples.length,
    };
  }

  // Inverse-variance weighted centroid (weight = 1 / accuracy^2)
  let totalWeight = 0;
  let weightedLat = 0;
  let weightedLng = 0;
  for (const s of cluster) {
    const sigma = Math.max(2, s.accuracy);
    const w = 1 / (sigma * sigma);
    totalWeight += w;
    weightedLat += s.lat * w;
    weightedLng += s.lng * w;
  }

  const combinedAccuracy = Math.sqrt(1 / totalWeight);

  return {
    lat: Number((weightedLat / totalWeight).toFixed(6)),
    lng: Number((weightedLng / totalWeight).toFixed(6)),
    // Never claim accuracy tighter than half the best single fix (conservative)
    accuracy: Math.max(1, Math.round(Math.max(combinedAccuracy, best.accuracy * 0.65))),
    samplesCount: samples.length,
    timestamp: Date.now(),
  };
}

/**
 * Progressively captures GPS fixes via watchPosition (enableHighAccuracy: true, maximumAge: 0)
 * and resolves with the sharpest, outlier-filtered, weighted coordinate.
 */
export function captureHighAccuracyPosition(
  options: HighAccuracyOptions = {}
): Promise<HighAccuracyResult> {
  const {
    targetAccuracyMeters = 12,
    maxWaitMs = 8000,
    onProgress,
    signal,
  } = options;

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }

  return new Promise((resolve) => {
    const samples: HighAccuracyFix[] = [];
    let bestFix: HighAccuracyFix | null = null;
    let settled = false;
    let watchId: number | null = null;
    let timerId: number | null = null;

    const cleanup = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    const finish = (result: HighAccuracyResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const finalizeBest = () => {
      if (samples.length > 0) {
        finish({ ok: true, fix: combineRefinedFixes(samples) });
      } else {
        finish({ ok: false, reason: 'timeout' });
      }
    };

    const handleAbort = () => {
      cleanup();
      if (!settled) {
        settled = true;
        resolve(
          samples.length > 0
            ? { ok: true, fix: combineRefinedFixes(samples) }
            : { ok: false, reason: 'timeout' }
        );
      }
    };

    if (signal) {
      if (signal.aborted) {
        resolve({ ok: false, reason: 'timeout' });
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    timerId = window.setTimeout(finalizeBest, maxWaitMs);

    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const acc = pos.coords.accuracy;
          if (!isValidCoordinate(lat, lng, acc)) return;

          const fix: HighAccuracyFix = {
            lat,
            lng,
            accuracy: acc,
            samplesCount: samples.length + 1,
            timestamp: pos.timestamp || Date.now(),
          };
          samples.push(fix);

          if (!bestFix || fix.accuracy < bestFix.accuracy) {
            bestFix = fix;
            onProgress?.(combineRefinedFixes(samples));
          }

          // Exit immediately on ultra-sharp GNSS lock (<= 8m) or after >=2 good fixes (<= target)
          if (fix.accuracy <= 8 || (samples.length >= 2 && bestFix.accuracy <= targetAccuracyMeters)) {
            finalizeBest();
          }
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            finish({ ok: false, reason: 'denied' });
            return;
          }
          // If we already gathered a valid fix before timeout/error, return it
          if (samples.length > 0) {
            finalizeBest();
          } else if (err.code === err.TIMEOUT) {
            finish({ ok: false, reason: 'timeout' });
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: Math.max(10000, maxWaitMs + 4000),
        }
      );
    } catch {
      finish({ ok: false, reason: 'unavailable' });
    }
  });
}
