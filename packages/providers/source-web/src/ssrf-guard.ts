import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

import {
  KnowledgeGraphProviderError,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';

export interface SsrfGuardOptions {
  readonly allowPrivateAddresses?: boolean | undefined;
}

/** Rangos no enrutables en Internet (registros de propósito especial de la IANA). */
const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}

/** Solo 2000::/3 es unicast global; dentro quedan túneles que ocultan una IPv4. */
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');
const blockedIpv6 = new BlockList();
for (const [network, prefix] of [
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
] as const) {
  blockedIpv6.addSubnet(network, prefix, 'ipv6');
}

export function isPrivateAddress(address: string): boolean {
  const plain = address.split('%', 1)[0]!;
  return isIP(plain) === 4
    ? blocked.check(plain, 'ipv4')
    : !globalIpv6.check(plain, 'ipv6') || blockedIpv6.check(plain, 'ipv6');
}

function isLocalHostname(hostname: string): boolean {
  return /(?:^|\.)(?:localhost|localdomain|local|internal|home\.arpa)$/.test(
    hostname,
  );
}

function blockedHostError(): KnowledgeGraphValidationError {
  return new KnowledgeGraphValidationError([
    { path: 'url', reason: 'Requests to local or private hosts are blocked.' },
  ]);
}

function bareHostname(url: URL): string {
  return url.hostname.toLowerCase().replace(/^\[|\]$|\.$/g, '');
}

/** Comprueba esquema y host sin acceder a la red. */
export function assertUrlAllowedForFetch(
  rawUrl: string,
  options: SsrfGuardOptions,
): URL {
  if (!URL.canParse(rawUrl)) {
    throw new KnowledgeGraphValidationError([
      { path: 'url', reason: 'Invalid URL.' },
    ]);
  }
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new KnowledgeGraphValidationError([
      { path: 'url', reason: 'Only http and https URLs are allowed.' },
    ]);
  }
  if (options.allowPrivateAddresses !== true) {
    const hostname = bareHostname(parsed);
    if (
      isIP(hostname) === 0
        ? isLocalHostname(hostname)
        : isPrivateAddress(hostname)
    ) {
      throw blockedHostError();
    }
  }
  return parsed;
}

/** Rechaza nombres públicos cuyo DNS apunta a una dirección privada. */
export async function assertHostResolvesPublicly(
  url: URL,
  options: SsrfGuardOptions,
): Promise<void> {
  const hostname = bareHostname(url);
  if (options.allowPrivateAddresses === true || isIP(hostname) !== 0) {
    return;
  }
  let addresses: readonly { readonly address: string }[];
  try {
    addresses = await lookup(hostname, { all: true });
  } catch (cause) {
    throw new KnowledgeGraphProviderError(
      `Host ${hostname} could not be resolved.`,
      { cause, retryable: true },
    );
  }
  if (addresses.some(({ address }) => isPrivateAddress(address))) {
    throw blockedHostError();
  }
}
