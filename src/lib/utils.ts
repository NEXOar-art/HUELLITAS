import { Timestamp } from 'firebase/firestore';
import { FIELD_LIMITS, Pet, PET_CODE_REGEX, PublicSighting } from '../types';

export function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function generatePetCode(petName?: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  const cleanPrefix = (petName || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
  return cleanPrefix.length >= 2 ? `HUE-${cleanPrefix}-${suffix}` : `HUE-${suffix}`;
}

export function normalizePetCode(input: string): string {
  return input
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, FIELD_LIMITS.petCodeMax);
}

export function isValidPetCodeFormat(code: string): boolean {
  return (
    code.length >= FIELD_LIMITS.petCodeMin &&
    code.length <= FIELD_LIMITS.petCodeMax &&
    PET_CODE_REGEX.test(code)
  );
}

export function getAppBaseUrl(): string {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://huellitas.app';
  const rawBase = import.meta.env.BASE_URL || '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${origin}${normalizedBase}`;
}

/**
 * Direct QR URL: scanning the QR code opens HUELLITAS directly on the pet's full public card
 * without an intermediate gate. Uses query params so it works on 100% of static hosts and subpaths.
 */
export function getPublicPetUrl(petCode: string): string {
  const base = getAppBaseUrl();
  return `${base}?mascota=${encodeURIComponent(petCode)}&origen=qr`;
}

/**
 * NFC Collar URL: tapping the collar NFC tag opens HUELLITAS in "Te Encontré" so the person
 * can enter the alphanumeric code printed on the collar and automatically open the pet's card.
 */
export function getNfcCollarUrl(): string {
  const base = getAppBaseUrl();
  return `${base}?modo=encontre&origen=nfc`;
}

// Privacy jitter: displaces exact GPS ~280m–420m for public approximate maps
export function jitterCoordinates(lat: number, lng: number): { lat: number; lng: number } {
  const angle = Math.random() * 2 * Math.PI;
  const distanceMeters = 280 + Math.random() * 140;
  const latOffset = (distanceMeters * Math.cos(angle)) / 111320;
  const lngOffset =
    (distanceMeters * Math.sin(angle)) / (111320 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
  const clampedLat = Math.max(-89.9, Math.min(89.9, Number((lat + latOffset).toFixed(5))));
  const clampedLng = Math.max(-179.9, Math.min(179.9, Number((lng + lngOffset).toFixed(5))));
  return { lat: clampedLat, lng: clampedLng };
}

export function isValidPhotoUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (trimmed.startsWith('huellitas-photo:')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatRelativeDate(ts?: Timestamp | null): string {
  if (!ts) return 'Reciente';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Hace instantes';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Hace ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ayer';
  if (diffDays < 7) return `Hace ${diffDays} días`;
  return date.toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatFullDate(ts?: Timestamp | null): string {
  if (!ts) return 'Ahora';
  const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date();
  return date.toLocaleString('es-AR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function sanitizePhoneForWhatsApp(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

// Local interactive preview pet (never auto-written to Firestore)
export const DEMO_PET_CODE = 'DEMO-LUNA';

export const DEMO_PET: Pet = {
  petCode: DEMO_PET_CODE,
  ownerId: 'demo-preview',
  name: 'Luna',
  species: 'perro',
  breed: 'Golden Retriever',
  age: '3 años',
  color: 'Dorado claro',
  size: 'grande',
  traits:
    'Lleva un collar de cuero verde profundo con medalla circular de bronce. Muy dócil, responde a su nombre y suele acercarse si la llaman suavemente.',
  careNotes:
    'Alérgica al pollo. Toma un comprimido masticable por la mañana. Por favor ofrecerle agua fresca y mantenerla en un lugar tranquilo.',
  photoUrl: '/src/assets/images/hero_huellitas_pet_1798487640443.jpg',
  publicContactName: '',
  publicContactPhone: '+54 9 11 5555-0192',
  publicContactEmail: '',
  shareContactPublicly: true,
  status: 'lost',
  alertsEnabled: true,
  approxAreaName: 'Zona Parque Centenario (vista previa interactiva)',
  approxLat: -34.6065,
  approxLng: -58.4357,
  rewardNote: 'Esta es una ficha interactiva de demostración para probar el escaneo NFC de HUELLITAS.',
  nfcWritesCount: 2,
};

export const DEMO_PUBLIC_SIGHTINGS: PublicSighting[] = [
  {
    id: 'demo-1',
    petCode: DEMO_PET_CODE,
    approxLat: -34.6052,
    approxLng: -58.4335,
    zoneLabel: 'Cercanías de Av. Díaz Vélez',
    source: 'nfc',
    finderNote: 'Vista caminando tranquila cerca de los árboles del parque.',
    createdAt: Timestamp.fromMillis(Date.now() - 1000 * 60 * 38),
  },
  {
    id: 'demo-2',
    petCode: DEMO_PET_CODE,
    approxLat: -34.6081,
    approxLng: -58.4379,
    zoneLabel: 'Sector oeste del lago',
    source: 'qr',
    finderNote: 'Le ofrecimos agua junto al banco de la entrada.',
    createdAt: Timestamp.fromMillis(Date.now() - 1000 * 60 * 145),
  },
];

export const DEFAULT_MAP_CENTER = { lat: -34.6037, lng: -58.3816 };

export interface ParsedAppRoute {
  view: 'pet' | 'finder' | null;
  petCode: string | null;
  source: 'nfc' | 'qr' | 'web';
  openDirectly: boolean;
}

export function parseAppRouteFromUrl(): ParsedAppRoute {
  if (typeof window === 'undefined') {
    return { view: null, petCode: null, source: 'web', openDirectly: false };
  }

  const params = new URLSearchParams(window.location.search);
  const rawOrigin = (params.get('origen') || params.get('source') || '').toLowerCase();
  const mode = (params.get('modo') || '').toLowerCase();

  // Direct pet link via query param (?mascota=CODIGO&origen=qr) — works on all static hosts
  const queryCode = params.get('mascota');
  if (queryCode) {
    const normalized = normalizePetCode(queryCode);
    const source: 'nfc' | 'qr' | 'web' =
      rawOrigin === 'nfc' ? 'nfc' : rawOrigin === 'web' ? 'web' : 'qr';
    // QR scans and direct ?mascota=CODIGO links open the pet card immediately without a gate
    return {
      view: 'pet',
      petCode: normalized,
      source,
      openDirectly: rawOrigin !== 'gate',
    };
  }

  // NFC collar entry URL (?modo=encontre&origen=nfc) or /te-encontre opens Finder with code input
  if (
    mode === 'encontre' ||
    mode === 'finder' ||
    /\/te-encontre\/?$/i.test(window.location.pathname)
  ) {
    return {
      view: 'finder',
      petCode: null,
      source: rawOrigin === 'nfc' ? 'nfc' : rawOrigin === 'qr' ? 'qr' : 'web',
      openDirectly: true,
    };
  }

  // Path-based pet route (/mascota/CODIGO)
  const pathMatch = window.location.pathname.match(/\/mascota\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1]) {
    const normalized = normalizePetCode(decodeURIComponent(pathMatch[1]));
    const isQr = rawOrigin === 'qr';
    return {
      view: 'pet',
      petCode: normalized,
      source: isQr ? 'qr' : rawOrigin === 'web' ? 'web' : 'nfc',
      openDirectly: isQr,
    };
  }

  return { view: null, petCode: null, source: 'web', openDirectly: false };
}

export function parsePetRouteFromUrl(): string | null {
  return parseAppRouteFromUrl().petCode;
}

export function generateId(prefix = 's'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generateSecureRoomId(prefix = 'ch'): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(28);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let token = '';
  for (let i = 0; i < bytes.length; i++) {
    token += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}_${token}`;
}
