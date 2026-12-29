// Deterministic registry of 5,000 official pre-established HUELLITAS alphanumeric collar codes.
// Generated with a fixed mathematical permutation so the exact same 5,000 unique codes exist
// everywhere without consuming 5,000 Firestore write units on boot.

export const TOTAL_OFFICIAL_CODES = 5000;
export const ADMIN_ACCESS_PIN = '0608';

// Unambiguous uppercase alphanumeric alphabet (no 0/O, 1/I confusion on engraved collars)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface OfficialCodeEntry {
  serial: number;
  code: string;
}

function hashSerial(n: number): string {
  // Deterministic 32-bit mixing (Murmur3-style finalizer)
  let h = (n * 2654435761) ^ 0x5f3759df;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h = (h ^ (h >>> 16)) >>> 0;

  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += ALPHABET[h % ALPHABET.length];
    h = Math.floor(h / ALPHABET.length) ^ ((n + i * 17) >>> 0);
  }
  return suffix;
}

let cachedCodes: OfficialCodeEntry[] | null = null;
let cachedMap: Map<string, number> | null = null;

export function getOfficialCodes(): OfficialCodeEntry[] {
  if (cachedCodes) return cachedCodes;
  const list: OfficialCodeEntry[] = [];
  const map = new Map<string, number>();

  for (let i = 1; i <= TOTAL_OFFICIAL_CODES; i++) {
    const padded = String(i).padStart(4, '0');
    const code = `HL-${padded}-${hashSerial(i)}`;
    list.push({ serial: i, code });
    map.set(code, i);
  }

  cachedCodes = list;
  cachedMap = map;
  return list;
}

export function getOfficialCodeSerial(code: string): number {
  if (!cachedMap) getOfficialCodes();
  return cachedMap?.get(code.toUpperCase().trim()) ?? 0;
}

export function isOfficialCode(code: string): boolean {
  return getOfficialCodeSerial(code) > 0;
}

export function findNextAvailableCode(usedCodes: Set<string>): OfficialCodeEntry | null {
  const all = getOfficialCodes();
  for (const entry of all) {
    if (!usedCodes.has(entry.code)) {
      return entry;
    }
  }
  return null;
}

export function exportCodesToCsv(
  entries: Array<{ serial: number; code: string; used: boolean; petCode?: string }>
): void {
  const header = 'Numero,Codigo,Estado,MascotaVinculada\n';
  const rows = entries
    .map(
      (e) =>
        `${e.serial},${e.code},${e.used ? 'USADO' : 'DISPONIBLE'},${e.petCode || ''}`
    )
    .join('\n');
  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `HUELLITAS-codigos-collar-${entries.length}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
