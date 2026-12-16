import dns from 'node:dns/promises';
import net from 'node:net';

export interface EndpointValidationResult {
  ok: boolean;
  url?: URL;
  resolvedIps?: string[];
  code?: 'INVALID_URL' | 'UNSUPPORTED_PROTOCOL' | 'CREDENTIALS_FORBIDDEN' | 'SSRF_BLOCKED' | 'DNS_FAILED';
  error?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let val = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    val = (val << 8) | n;
  }
  return val >>> 0;
}

function inCidr4(ipInt: number, base: string, maskBits: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (baseInt === null) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const clean = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0].toLowerCase();
  if (!clean) return true;

  // Handle IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  if (clean.startsWith('::ffff:')) {
    const tail = clean.slice(7);
    if (net.isIPv4(tail)) {
      return isPrivateOrReservedIp(tail);
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (Number.isFinite(hi) && Number.isFinite(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIp(ipv4);
      }
    }
  }

  if (net.isIPv4(clean)) {
    const ipInt = ipv4ToInt(clean);
    if (ipInt === null) return true;
    const blockedRanges: Array<[string, number]> = [
      ['0.0.0.0', 8],       // "This" network
      ['10.0.0.0', 8],      // RFC 1918 private
      ['100.64.0.0', 10],   // RFC 6598 CGNAT
      ['127.0.0.0', 8],     // Loopback
      ['169.254.0.0', 16],  // Link-local & cloud metadata
      ['172.16.0.0', 12],   // RFC 1918 private
      ['192.0.0.0', 24],    // IETF protocol assignments
      ['192.0.2.0', 24],    // TEST-NET-1
      ['192.168.0.0', 16],  // RFC 1918 private
      ['198.18.0.0', 15],   // Benchmarking
      ['198.51.100.0', 24], // TEST-NET-2
      ['203.0.113.0', 24],  // TEST-NET-3
      ['224.0.0.0', 4],     // Multicast
      ['240.0.0.0', 4],     // Reserved / Broadcast
    ];
    return blockedRanges.some(([base, bits]) => inCidr4(ipInt, base, bits));
  }

  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1' || clean === '0:0:0:0:0:0:0:1' || clean === '0:0:0:0:0:0:0:0') {
      return true;
    }
    const firstWord = parseInt(clean.split(':')[0] || '0', 16);
    if (!Number.isFinite(firstWord)) return true;
    if ((firstWord & 0xfe00) === 0xfc00) return true; // fc00::/7 Unique local
    if ((firstWord & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-local
    if ((firstWord & 0xff00) === 0xff00) return true; // ff00::/8 Multicast
    return false;
  }

  return true;
}

export async function validateExternalEndpointUrl(
  rawUrl: string,
  options?: {
    lookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
    skipDnsLookup?: boolean;
  },
): Promise<EndpointValidationResult> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, code: 'INVALID_URL', error: 'آدرس Endpoint خالی است.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, code: 'INVALID_URL', error: 'فرمت آدرس URL نامعتبر است.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      code: 'UNSUPPORTED_PROTOCOL',
      error: `پروتکل ${parsed.protocol} مجاز نیست؛ فقط http یا https پشتیبانی می‌شود.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'CREDENTIALS_FORBIDDEN',
      error: 'قرار دادن نام کاربری یا رمز عبور داخل URL مجاز نیست.',
    };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    return {
      ok: false,
      code: 'SSRF_BLOCKED',
      error: `آدرس داخلی یا لوکال (${host}) از مسیر رله سرور قابل تست نیست؛ از حالت «اتصال مستقیم مرورگر» استفاده کنید.`,
    };
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        code: 'SSRF_BLOCKED',
        error: `IP خصوصی یا رزروشده (${host}) از مسیر رله سرور مسدود است.`,
      };
    }
    return { ok: true, url: parsed, resolvedIps: [host] };
  }

  if (options?.skipDnsLookup) {
    return { ok: true, url: parsed, resolvedIps: [] };
  }

  try {
    const lookupFn = options?.lookup || ((h: string) => dns.lookup(h, { all: true }));
    const records = await lookupFn(host);
    if (!records || records.length === 0) {
      return {
        ok: false,
        code: 'DNS_FAILED',
        error: `نام دامنه (${host}) به آدرس IP ترجمه نشد.`,
      };
    }
    const resolvedIps = records.map((r) => r.address);
    for (const ip of resolvedIps) {
      if (isPrivateOrReservedIp(ip)) {
        return {
          ok: false,
          code: 'SSRF_BLOCKED',
          error: `دامنه (${host}) به IP خصوصی (${ip}) اشاره می‌کند و از مسیر سرور مجاز نیست.`,
        };
      }
    }
    return { ok: true, url: parsed, resolvedIps };
  } catch (err: any) {
    return {
      ok: false,
      code: 'DNS_FAILED',
      error: `خطا در DNS برای ${host}: ${err?.code || err?.message || err}`,
    };
  }
}
