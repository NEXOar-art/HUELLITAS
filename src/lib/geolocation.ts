// Multi-sample high-precision GPS positioning utility.
// Captures multiple distinct GNSS/network readings via watchPosition,
// rejects multipath outliers using a spatial median filter, and computes
// a recency + inverse-variance weighted centroid closer to the real location.

export interface HighAccuracyFix {
  lat: number;
  lng: number;
  accuracy: number;
  /** Total distinct valid readings collected */
  samplesCount: number;
  /** Number of readings kept after outlier filtering */
  usedSamplesCount: number;
  /** Target number of readings requested */
  targetSamples: number;
  /** Sharpest single reading accuracy (meters) */
  bestSingleAccuracy: number;
  timestamp: number;
}

export type HighAccuracyResult =
  | { ok: true; fix: HighAccuracyFix }
  | { ok: false; reason: 'unavailable' | 'denied' | 'timeout' };

export interface HighAccuracyOptions {
  /** Desired accuracy threshold (meters) before considering early completion. Default: 12m */
  targetAccuracyMeters?: number;
  /** Minimum distinct samples required before finishing early. Default: 3 */
  minSamples?: number;
  /** Target number of samples to fuse for a rock-solid centroid. Default: 5 */
  targetSamples?: number;
  /** Maximum refinement window before returning the best fused fix (ms). Default: 14000ms */
  maxWaitMs?: number;
  /** Called on every accepted sample with the latest fused estimate */
  onProgress?: (fix: HighAccuracyFix) => void;
  /** Optional AbortSignal to stop watching on unmount */
  signal?: AbortSignal;
}

interface RawSample {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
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
  if (meters <= 12) return 'Alta precisión';
  if (meters <= 30) return 'Buena precisión';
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

function isDuplicateSample(prev: RawSample, next: RawSample): boolean {
  const sameTime = Math.abs(next.timestamp - prev.timestamp) < 150;
  const dist = haversineMeters(prev.lat, prev.lng, next.lat, next.lng);
  return sameTime && dist < 0.25 && Math.abs(next.accuracy - prev.accuracy) < 0.5;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function combineRefinedFixes(
  samples: RawSample[],
  targetSamples: number
): HighAccuracyFix {
  const sortedByAcc = [...samples].sort((a, b) => a.accuracy - b.accuracy);
  const best = sortedByAcc[0];
  const bestSingleAccuracy = Math.max(1, Math.round(best.accuracy));

  if (samples.length === 1) {
    return {
      lat: Number(best.lat.toFixed(6)),
      lng: Number(best.lng.toFixed(6)),
      accuracy: bestSingleAccuracy,
      samplesCount: 1,
      usedSamplesCount: 1,
      targetSamples,
      bestSingleAccuracy,
      timestamp: best.timestamp,
    };
  }

  // Stage 1: Discard coarse Wi-Fi / cell jumps once tighter GNSS readings exist
  const hasDecentFix = best.accuracy <= 60;
  const accuracyCeiling = hasDecentFix
    ? Math.max(best.accuracy * 2.5, 45)
    : Math.max(best.accuracy * 2.0, 250);
  const qualitySet = sortedByAcc.filter((s) => s.accuracy <= accuracyCeiling);
  const candidates = qualitySet.length > 0 ? qualitySet : [best];

  // Stage 2: Spatial median outlier rejection (removes multipath reflections)
  let cluster = candidates;
  if (candidates.length >= 3) {
    const medLat = median(candidates.map((s) => s.lat));
    const medLng = median(candidates.map((s) => s.lng));
    const dists = candidates.map((s) => haversineMeters(medLat, medLng, s.lat, s.lng));
    const medDist = median(dists);
    const distanceCeiling = Math.max(medDist * 2.5, best.accuracy * 2.2, 25);

    const filtered = candidates.filter((_, idx) => dists[idx] <= distanceCeiling);
    if (filtered.length >= 2) {
      cluster = filtered;
    }
  } else if (candidates.length === 2) {
    const pairDist = haversineMeters(
      candidates[0].lat,
      candidates[0].lng,
      candidates[1].lat,
      candidates[1].lng
    );
    // If the two fixes disagree wildly, trust the tighter one instead of averaging midpoint
    if (pairDist > Math.max(candidates[0].accuracy * 3, 60)) {
      cluster = [candidates[0]];
    }
  }

  if (cluster.length === 1) {
    const only = cluster[0];
    return {
      lat: Number(only.lat.toFixed(6)),
      lng: Number(only.lng.toFixed(6)),
      accuracy: Math.max(1, Math.round(only.accuracy)),
      samplesCount: samples.length,
      usedSamplesCount: 1,
      targetSamples,
      bestSingleAccuracy,
      timestamp: only.timestamp,
    };
  }

  // Stage 3: Inverse-variance + mild recency weighted centroid
  const newestTs = Math.max(...cluster.map((s) => s.timestamp));
  const oldestTs = Math.min(...cluster.map((s) => s.timestamp));
  const span = Math.max(1, newestTs - oldestTs);

  let totalWeight = 0;
  let weightedLat = 0;
  let weightedLng = 0;
  let inverseVarSum = 0;

  for (const s of cluster) {
    const sigma = Math.max(2, s.accuracy);
    const baseWeight = 1 / (sigma * sigma);
    const recencyRatio = (s.timestamp - oldestTs) / span; // 0 (oldest) -> 1 (newest)
    const recencyBoost = 0.85 + 0.3 * recencyRatio;
    const w = baseWeight * recencyBoost;

    totalWeight += w;
    inverseVarSum += baseWeight;
    weightedLat += s.lat * w;
    weightedLng += s.lng * w;
  }

  const fusedLat = weightedLat / totalWeight;
  const fusedLng = weightedLng / totalWeight;
  const theoreticalAccuracy = Math.sqrt(1 / inverseVarSum);

  // Include empirical cluster spread so reported accuracy stays honest
  const maxSpread = Math.max(
    ...cluster.map((s) => haversineMeters(fusedLat, fusedLng, s.lat, s.lng))
  );
  const spreadAdjusted = Math.max(theoreticalAccuracy, maxSpread * 0.55);

  return {
    lat: Number(fusedLat.toFixed(6)),
    lng: Number(fusedLng.toFixed(6)),
    accuracy: Math.max(
      1,
      Math.round(Math.max(spreadAdjusted, best.accuracy * 0.6))
    ),
    samplesCount: samples.length,
    usedSamplesCount: cluster.length,
    targetSamples,
    bestSingleAccuracy,
    timestamp: Date.now(),
  };
}

/**
 * Progressively captures multiple distinct GPS readings via watchPosition
 * (enableHighAccuracy: true, maximumAge: 0) and resolves with the outlier-filtered,
 * weighted centroid closest to the real position.
 */
export function captureHighAccuracyPosition(
  options: HighAccuracyOptions = {}
): Promise<HighAccuracyResult> {
  const {
    targetAccuracyMeters = 12,
    minSamples = 3,
    targetSamples = 5,
    maxWaitMs = 14000,
    onProgress,
    signal,
  } = options;

  const effectiveMinSamples = Math.max(1, minSamples);
  const effectiveTargetSamples = Math.max(effectiveMinSamples, targetSamples);

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }

  return new Promise((resolve) => {
    const samples: RawSample[] = [];
    let bestAccuracy = Infinity;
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
        finish({ ok: true, fix: combineRefinedFixes(samples, effectiveTargetSamples) });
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
            ? { ok: true, fix: combineRefinedFixes(samples, effectiveTargetSamples) }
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

          const nextSample: RawSample = {
            lat,
            lng,
            accuracy: acc,
            timestamp: pos.timestamp || Date.now(),
          };

          const prevSample = samples[samples.length - 1];
          if (prevSample && isDuplicateSample(prevSample, nextSample)) {
            return;
          }

          samples.push(nextSample);
          if (acc < bestAccuracy) {
            bestAccuracy = acc;
          }

          const currentFused = combineRefinedFixes(samples, effectiveTargetSamples);
          onProgress?.(currentFused);

          // Finish only after collecting multiple distinct positions for true accuracy:
          // - targetSamples reached with solid accuracy (<= max(target*1.5, 20)m)
          // - OR minSamples reached with ultra-sharp GNSS consensus (<= 8m)
          const reachedFullConsensus =
            samples.length >= effectiveTargetSamples &&
            bestAccuracy <= Math.max(targetAccuracyMeters * 1.6, 20);
          const reachedUltraLock =
            samples.length >= effectiveMinSamples &&
            currentFused.usedSamplesCount >= Math.min(effectiveMinSamples, 3) &&
            currentFused.accuracy <= 8;
          const reachedManySamples = samples.length >= effectiveTargetSamples + 2;

          if (reachedFullConsensus || reachedUltraLock || reachedManySamples) {
            finalizeBest();
          }
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            finish({ ok: false, reason: 'denied' });
            return;
          }
          if (samples.length > 0) {
            finalizeBest();
          } else if (err.code === err.TIMEOUT) {
            finish({ ok: false, reason: 'timeout' });
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: Math.max(12000, maxWaitMs + 4000),
        }
      );
    } catch {
      finish({ ok: false, reason: 'unavailable' });
    }
  });
}
