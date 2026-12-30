// Multi-sample high-precision GPS positioning utility.
// Combines a 2D local-ENU Kalman filter, Mahalanobis innovation outlier gating,
// spatial median filtering, and a strict maximum accuracy margin (default ±60 m)
// so coarse IP/cell-tower readings (e.g. ±2000 m) are never saved as exact sightings.

/** Maximum allowed uncertainty radius (meters) for an accepted automatic GPS sighting. */
export const MAX_GPS_ACCURACY_METERS = 60;

export interface HighAccuracyFix {
  lat: number;
  lng: number;
  accuracy: number;
  /** Total distinct valid readings collected inside the accepted margin */
  samplesCount: number;
  /** Number of readings kept after Kalman / outlier filtering */
  usedSamplesCount: number;
  /** Target number of readings requested */
  targetSamples: number;
  /** Sharpest single reading accuracy (meters) */
  bestSingleAccuracy: number;
  /** True when the reading meets the target maximum margin (e.g. <= 60 m) */
  meetsThreshold: boolean;
  /** True when the user explicitly confirmed the spot via map click or street address search */
  manualConfirmed?: boolean;
  timestamp: number;
}

export type HighAccuracyResult =
  | { ok: true; fix: HighAccuracyFix }
  | {
      ok: false;
      reason: 'unavailable' | 'denied' | 'timeout' | 'low_accuracy';
      /** Best coarse fix observed (ONLY for centering an interactive confirmation map) */
      bestCoarseFix?: HighAccuracyFix;
      maxAllowedAccuracyMeters?: number;
    };

export interface HighAccuracyOptions {
  /** Desired accuracy threshold (meters) before considering early completion. Default: 12m */
  targetAccuracyMeters?: number;
  /** Strict maximum allowed accuracy (meters) to accept an automatic fix. Default: 60m */
  maxAllowedAccuracyMeters?: number;
  /** Minimum distinct precise samples required before finishing early. Default: 3 */
  minSamples?: number;
  /** Target number of samples to fuse for a rock-solid estimate. Default: 5 */
  targetSamples?: number;
  /** Maximum refinement window waiting for a satellite lock (ms). Default: 25000ms */
  maxWaitMs?: number;
  /** Called on every accepted sample with the latest fused estimate (may show coarse progress while waiting) */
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
const METERS_PER_DEG_LAT = 111320;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

function metersPerDegLng(refLat: number): number {
  return Math.max(1, METERS_PER_DEG_LAT * Math.cos(toRadians(refLat)));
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
  if (meters <= MAX_GPS_ACCURACY_METERS) return 'Precisión válida (≤60 m)';
  return 'Señal imprecisa (>60 m)';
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

/**
 * Projects lat/lng samples onto a local East-North tangent plane (meters),
 * runs a 2D Kalman filter with Mahalanobis innovation gating to eliminate
 * multipath jumps, and returns the posterior fused position and honest radius.
 */
function combineRefinedFixes(
  samples: RawSample[],
  targetSamples: number,
  maxAllowedAccuracyMeters: number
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
      meetsThreshold: bestSingleAccuracy <= maxAllowedAccuracyMeters,
      timestamp: best.timestamp,
    };
  }

  // Stage 1: Discard readings dramatically coarser than the sharpest fix
  const hasSharpFix = best.accuracy <= maxAllowedAccuracyMeters;
  const accuracyCeiling = hasSharpFix
    ? Math.min(maxAllowedAccuracyMeters, Math.max(best.accuracy * 2.5, 35))
    : Math.max(best.accuracy * 2.0, 250);
  const qualitySet = sortedByAcc.filter((s) => s.accuracy <= accuracyCeiling);
  const candidates = qualitySet.length > 0 ? qualitySet : [best];

  // Stage 2: Spatial median outlier rejection
  let cluster = candidates;
  if (candidates.length >= 3) {
    const medLat = median(candidates.map((s) => s.lat));
    const medLng = median(candidates.map((s) => s.lng));
    const dists = candidates.map((s) => haversineMeters(medLat, medLng, s.lat, s.lng));
    const medDist = median(dists);
    const distanceCeiling = Math.max(medDist * 2.5, best.accuracy * 2.2, 20);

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
    if (pairDist > Math.max(candidates[0].accuracy * 3, 50)) {
      cluster = [candidates[0]];
    }
  }

  if (cluster.length === 1) {
    const only = cluster[0];
    const onlyAcc = Math.max(1, Math.round(only.accuracy));
    return {
      lat: Number(only.lat.toFixed(6)),
      lng: Number(only.lng.toFixed(6)),
      accuracy: onlyAcc,
      samplesCount: samples.length,
      usedSamplesCount: 1,
      targetSamples,
      bestSingleAccuracy,
      meetsThreshold: onlyAcc <= maxAllowedAccuracyMeters,
      timestamp: only.timestamp,
    };
  }

  // Stage 3: Chronological 2D Kalman filter in local ENU meters
  const refLat = best.lat;
  const refLng = best.lng;
  const scaleLng = metersPerDegLng(refLat);

  const toXY = (s: RawSample) => ({
    x: (s.lng - refLng) * scaleLng,
    y: (s.lat - refLat) * METERS_PER_DEG_LAT,
  });

  const chronological = [...cluster].sort((a, b) => a.timestamp - b.timestamp);
  const first = chronological[0];
  const firstXY = toXY(first);
  let stateX = firstXY.x;
  let stateY = firstXY.y;
  let variance = Math.max(4, first.accuracy * first.accuracy);
  let lastTs = first.timestamp;
  let usedCount = 1;

  // Low process noise assuming the finder is standing still or walking slowly (~0.7 m/s)
  const processNoisePerSec = 0.5;
  const mahalanobisGateSq = 12.25; // 3.5 sigma squared

  for (let i = 1; i < chronological.length; i++) {
    const s = chronological[i];
    const dtSec = Math.max(0.1, Math.min(30, (s.timestamp - lastTs) / 1000));
    lastTs = s.timestamp;

    // Predict step
    const predVar = variance + processNoisePerSec * dtSec;
    const measVar = Math.max(4, s.accuracy * s.accuracy);
    const { x, y } = toXY(s);

    // Innovation & Mahalanobis gating to reject multipath jumps
    const dx = x - stateX;
    const dy = y - stateY;
    const innovationVar = predVar + measVar;
    const mahaSq = (dx * dx + dy * dy) / innovationVar;
    if (mahaSq > mahalanobisGateSq && s.accuracy > best.accuracy * 1.4) {
      variance = predVar;
      continue;
    }

    // Update step (scalar isotropic gain)
    const gain = predVar / innovationVar;
    stateX += gain * dx;
    stateY += gain * dy;
    variance = (1 - gain) * predVar;
    usedCount += 1;
  }

  const fusedLat = refLat + stateY / METERS_PER_DEG_LAT;
  const fusedLng = refLng + stateX / scaleLng;
  const kalmanSigma = Math.sqrt(Math.max(1, variance));

  // Keep reported accuracy honest by factoring empirical spread of the kept samples
  const maxSpread = Math.max(
    ...cluster.map((s) => haversineMeters(fusedLat, fusedLng, s.lat, s.lng))
  );
  const honestAccuracy = Math.max(
    1,
    Math.round(Math.max(kalmanSigma, maxSpread * 0.55, best.accuracy * 0.55))
  );

  return {
    lat: Number(fusedLat.toFixed(6)),
    lng: Number(fusedLng.toFixed(6)),
    accuracy: honestAccuracy,
    samplesCount: samples.length,
    usedSamplesCount: usedCount,
    targetSamples,
    bestSingleAccuracy,
    meetsThreshold: honestAccuracy <= maxAllowedAccuracyMeters,
    timestamp: Date.now(),
  };
}

/**
 * Progressively captures multiple distinct GPS readings via watchPosition
 * (enableHighAccuracy: true, maximumAge: 0), filters them with a 2D ENU
 * Kalman filter, and rejects fixes coarser than maxAllowedAccuracyMeters (default 60 m).
 */
export function captureHighAccuracyPosition(
  options: HighAccuracyOptions = {}
): Promise<HighAccuracyResult> {
  const {
    targetAccuracyMeters = 12,
    maxAllowedAccuracyMeters = MAX_GPS_ACCURACY_METERS,
    minSamples = 3,
    targetSamples = 5,
    maxWaitMs = 25000,
    onProgress,
    signal,
  } = options;

  const effectiveMinSamples = Math.max(1, minSamples);
  const effectiveTargetSamples = Math.max(effectiveMinSamples, targetSamples);

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve({ ok: false, reason: 'unavailable' });
  }

  return new Promise((resolve) => {
    const preciseSamples: RawSample[] = [];
    const coarseSamples: RawSample[] = [];
    let bestPreciseAccuracy = Infinity;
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
      if (preciseSamples.length > 0) {
        const fused = combineRefinedFixes(
          preciseSamples,
          effectiveTargetSamples,
          maxAllowedAccuracyMeters
        );
        if (fused.accuracy <= maxAllowedAccuracyMeters) {
          finish({ ok: true, fix: fused });
          return;
        }
        finish({
          ok: false,
          reason: 'low_accuracy',
          bestCoarseFix: fused,
          maxAllowedAccuracyMeters,
        });
        return;
      }

      if (coarseSamples.length > 0) {
        const coarseFused = combineRefinedFixes(
          coarseSamples,
          effectiveTargetSamples,
          maxAllowedAccuracyMeters
        );
        finish({
          ok: false,
          reason: 'low_accuracy',
          bestCoarseFix: coarseFused,
          maxAllowedAccuracyMeters,
        });
        return;
      }

      finish({ ok: false, reason: 'timeout' });
    };

    const handleAbort = () => {
      cleanup();
      if (!settled) {
        settled = true;
        if (preciseSamples.length > 0) {
          const fused = combineRefinedFixes(
            preciseSamples,
            effectiveTargetSamples,
            maxAllowedAccuracyMeters
          );
          if (fused.accuracy <= maxAllowedAccuracyMeters) {
            resolve({ ok: true, fix: fused });
            return;
          }
          resolve({
            ok: false,
            reason: 'low_accuracy',
            bestCoarseFix: fused,
            maxAllowedAccuracyMeters,
          });
          return;
        }
        resolve({ ok: false, reason: 'timeout' });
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

          if (acc <= maxAllowedAccuracyMeters) {
            const prevPrecise = preciseSamples[preciseSamples.length - 1];
            if (prevPrecise && isDuplicateSample(prevPrecise, nextSample)) return;

            preciseSamples.push(nextSample);
            if (acc < bestPreciseAccuracy) {
              bestPreciseAccuracy = acc;
            }

            const currentFused = combineRefinedFixes(
              preciseSamples,
              effectiveTargetSamples,
              maxAllowedAccuracyMeters
            );
            onProgress?.(currentFused);

            const reachedFullConsensus =
              preciseSamples.length >= effectiveTargetSamples &&
              bestPreciseAccuracy <= Math.max(targetAccuracyMeters * 1.6, 20);
            const reachedUltraLock =
              preciseSamples.length >= effectiveMinSamples &&
              currentFused.usedSamplesCount >= Math.min(effectiveMinSamples, 3) &&
              currentFused.accuracy <= 10;
            const reachedAcceptableLock =
              preciseSamples.length >= effectiveTargetSamples &&
              currentFused.accuracy <= maxAllowedAccuracyMeters;
            const reachedManySamples = preciseSamples.length >= effectiveTargetSamples + 2;

            if (
              reachedFullConsensus ||
              reachedUltraLock ||
              reachedAcceptableLock ||
              reachedManySamples
            ) {
              finalizeBest();
            }
          } else {
            // Coarse fix (> maxAllowedAccuracyMeters): keep separately only as a map center hint
            const prevCoarse = coarseSamples[coarseSamples.length - 1];
            if (prevCoarse && isDuplicateSample(prevCoarse, nextSample)) return;
            coarseSamples.push(nextSample);

            if (preciseSamples.length === 0) {
              const coarseFused = combineRefinedFixes(
                coarseSamples,
                effectiveTargetSamples,
                maxAllowedAccuracyMeters
              );
              onProgress?.(coarseFused);
            }
          }
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            finish({ ok: false, reason: 'denied' });
            return;
          }
          if (preciseSamples.length > 0) {
            finalizeBest();
          } else if (err.code === err.TIMEOUT) {
            finalizeBest();
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: Math.max(15000, maxWaitMs + 5000),
        }
      );
    } catch {
      finish({ ok: false, reason: 'unavailable' });
    }
  });
}
