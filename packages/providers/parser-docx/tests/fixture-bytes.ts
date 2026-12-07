import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  bytesToLatin1String,
  latin1StringToBytes,
} from '../src/latin1-bytes.js';

const fixturesDirectory = path.dirname(fileURLToPath(import.meta.url));

export function fixtureBytes(name: string): Uint8Array {
  const filePath = path.join(fixturesDirectory, 'fixtures', name);
  return new Uint8Array(fs.readFileSync(filePath));
}

export function fixtureLatin1Content(name: string): string {
  return bytesToLatin1String(fixtureBytes(name));
}

export function contentFromBytes(bytes: Uint8Array): string {
  return bytesToLatin1String(bytes);
}

export function bytesFromLatin1(content: string): Uint8Array {
  return latin1StringToBytes(content);
}
