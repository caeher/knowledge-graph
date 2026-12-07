import { KnowledgeGraphValidationError } from '@knowledge-graph/contracts';

export interface SsrfGuardOptions {
  readonly allowPrivateAddresses?: boolean | undefined;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
]);

function parseIpv4Octets(hostname: string): number[] | undefined {
  const parts = hostname.split('.');
  if (parts.length !== 4) {
    return undefined;
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return undefined;
    }
    const value = Number.parseInt(part, 10);
    if (value > 255) {
      return undefined;
    }
    octets.push(value);
  }
  return octets;
}

function isPrivateIpv4(octets: readonly number[]): boolean {
  const [a, b] = octets;
  if (a === undefined || b === undefined) {
    return true;
  }
  if (a === 127) {
    return true;
  }
  if (a === 10) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 0) {
    return true;
  }
  return false;
}

function isPrivateIpv6(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  if (normalized === '::1' || normalized === '::') {
    return true;
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  if (normalized.startsWith('fe80')) {
    return true;
  }
  return false;
}

export function assertUrlAllowedForFetch(
  rawUrl: string,
  options: SsrfGuardOptions,
): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new KnowledgeGraphValidationError([
      { path: 'url', reason: 'Invalid URL.' },
    ]);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new KnowledgeGraphValidationError([
      { path: 'url', reason: 'Only http and https URLs are allowed.' },
    ]);
  }

  const allowPrivate = options.allowPrivateAddresses ?? false;
  if (allowPrivate) {
    return parsed;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'url',
        reason: 'Requests to local or private hosts are blocked.',
      },
    ]);
  }

  if (hostname.endsWith('.local')) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'url',
        reason: 'Requests to local or private hosts are blocked.',
      },
    ]);
  }

  const ipv4 = parseIpv4Octets(hostname);
  if (ipv4 !== undefined && isPrivateIpv4(ipv4)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'url',
        reason: 'Requests to local or private hosts are blocked.',
      },
    ]);
  }

  if (hostname.includes(':') && isPrivateIpv6(hostname)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'url',
        reason: 'Requests to local or private hosts are blocked.',
      },
    ]);
  }

  return parsed;
}
