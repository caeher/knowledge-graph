export interface RobotsRules {
  readonly disallowPrefixes: readonly string[];
}

export function parseRobotsTxt(text: string): RobotsRules {
  const lines = text.split(/\r?\n/);
  const disallowPrefixes: string[] = [];
  let activeAgent = false;

  for (const rawLine of lines) {
    const line = rawLine.split('#', 1)[0]?.trim() ?? '';
    if (line === '') {
      continue;
    }
    const colon = line.indexOf(':');
    if (colon < 0) {
      continue;
    }
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      activeAgent = value === '*' || value.toLowerCase() === 'knowledge-graph';
      continue;
    }
    if (key === 'disallow' && activeAgent) {
      if (value !== '') {
        disallowPrefixes.push(value);
      }
    }
  }

  return { disallowPrefixes };
}

export function isPathAllowedByRobots(
  pathname: string,
  rules: RobotsRules,
): boolean {
  for (const prefix of rules.disallowPrefixes) {
    if (pathname.startsWith(prefix)) {
      return false;
    }
  }
  return true;
}
