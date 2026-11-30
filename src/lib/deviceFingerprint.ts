/**
 * Lightweight, privacy-safe Device Fingerprint for Amanat Anti-Collusion Shield (Layer 2).
 * Zero images, zero external API calls, ~28 bytes per hash.
 *
 * Format: "hw_<10hex>.tk_<12hex>"
 *  - hw_<10hex>: deterministic hardware/browser trait hash (same across normal & incognito tabs on same phone)
 *  - tk_<12hex>: persistent local device token stored in localStorage (distinguishes identical phone models)
 */

const DEVICE_TOKEN_KEY = 'amanat_device_token_v1';

async function sha256Hex(input: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback to deterministic FNV-1a 64-bit style hex
  }
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

function getOrCreateLocalToken(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'nostorage0000';
    let existing = window.localStorage.getItem(DEVICE_TOKEN_KEY);
    if (existing && existing.length >= 12) return existing;
    const bytes = new Uint8Array(12);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    existing = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 12);
    window.localStorage.setItem(DEVICE_TOKEN_KEY, existing);
    return existing;
  } catch {
    return 'ephemeral000';
  }
}

function collectHardwareTraits(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'ssr-node';
  }
  const nav = navigator as Navigator & { deviceMemory?: number };
  const scr = window.screen;
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  const traits = [
    nav.userAgent || '',
    nav.platform || '',
    nav.language || '',
    String(nav.hardwareConcurrency || ''),
    String(nav.deviceMemory || ''),
    String(nav.maxTouchPoints || ''),
    `${scr?.width || 0}x${scr?.height || 0}x${scr?.colorDepth || 0}`,
    String(window.devicePixelRatio || 1),
    tz,
  ];
  return traits.join('|');
}

export async function getDeviceFingerprint(): Promise<string> {
  const hwRaw = collectHardwareTraits();
  const hwHash = (await sha256Hex(hwRaw)).slice(0, 10);
  const tk = getOrCreateLocalToken().slice(0, 12);
  return `hw_${hwHash}.tk_${tk}`;
}

export function extractHardwarePart(deviceHash?: string | null): string | null {
  if (!deviceHash) return null;
  const parts = deviceHash.split('.');
  return parts[0] && parts[0].startsWith('hw_') ? parts[0] : null;
}

export function formatShortDeviceTag(deviceHash?: string | null): string {
  if (!deviceHash) return 'Unbound';
  const tk = deviceHash.split('.')[1] ?? deviceHash;
  return `#${tk.replace(/^tk_/, '').slice(0, 6).toUpperCase()}`;
}

/**
 * Haversine distance in kilometers between two GPS coordinates.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
