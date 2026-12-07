export const ROBOTS_USER_AGENT = 'knowledge-graph';

interface RobotsRule {
  readonly allow: boolean;
  readonly pattern: string;
}

export interface RobotsRules {
  readonly rules: readonly RobotsRule[];
}

export const ALLOW_ALL: RobotsRules = { rules: [] };
export const DISALLOW_ALL: RobotsRules = {
  rules: [{ allow: false, pattern: '/' }],
};

/** Interpreta `robots.txt` según el RFC 9309 para {@link ROBOTS_USER_AGENT}. */
export function parseRobotsTxt(text: string): RobotsRules {
  const own: RobotsRule[] = [];
  const everyone: RobotsRule[] = [];
  let hasOwnGroup = false;
  let targets: RobotsRule[][] = [];
  let readingAgents = false;

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const match = /^\s*([\w-]+)\s*:([^#]*)/.exec(rawLine);
    if (match === null) {
      continue;
    }
    const key = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (key === 'user-agent') {
      // Varias líneas seguidas comparten las reglas que vienen después.
      if (!readingAgents) {
        targets = [];
        readingAgents = true;
      }
      if (value === '*') {
        targets.push(everyone);
      } else if (value.toLowerCase() === ROBOTS_USER_AGENT) {
        hasOwnGroup = true;
        targets.push(own);
      }
    } else if (key === 'allow' || key === 'disallow') {
      readingAgents = false;
      if (value !== '') {
        for (const target of targets) {
          target.push({ allow: key === 'allow', pattern: value });
        }
      }
    }
  }
  return { rules: hasOwnGroup ? own : everyone };
}

function matchesPattern(path: string, rawPattern: string): boolean {
  const anchored = rawPattern.endsWith('$');
  const [prefix, ...parts] = (
    anchored ? rawPattern.slice(0, -1) : rawPattern
  ).split('*');
  if (!path.startsWith(prefix!)) {
    return false;
  }
  let position = prefix!.length;
  if (parts.length === 0) {
    return !anchored || position === path.length;
  }
  const last = parts.pop()!;
  for (const part of parts) {
    const index = path.indexOf(part, position);
    if (index < 0) {
      return false;
    }
    position = index + part.length;
  }
  return anchored
    ? path.length - last.length >= position && path.endsWith(last)
    : path.includes(last, position);
}

/** Gana la regla más larga y, si empatan, la que permite. */
export function isAllowedByRobots(url: URL, { rules }: RobotsRules): boolean {
  const path = url.pathname + url.search;
  let best: RobotsRule | undefined;
  for (const rule of rules) {
    if (
      matchesPattern(path, rule.pattern) &&
      (best === undefined ||
        rule.pattern.length > best.pattern.length ||
        (rule.pattern.length === best.pattern.length && rule.allow))
    ) {
      best = rule;
    }
  }
  return best?.allow ?? true;
}
