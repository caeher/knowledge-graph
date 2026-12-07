export function uniqueSorted(ids: readonly string[]): readonly string[] {
  return [...new Set(ids)].sort((left, right) => left.localeCompare(right));
}

export function reuseIds(
  previous: readonly string[],
  next: readonly string[],
): readonly string[] {
  if (previous.length !== next.length) {
    return next;
  }
  for (let index = 0; index < previous.length; index += 1) {
    if (previous[index] !== next[index]) {
      return next;
    }
  }
  return previous;
}

export function addIds(
  previous: readonly string[],
  incoming: readonly string[],
): readonly string[] {
  return reuseIds(previous, uniqueSorted([...previous, ...incoming]));
}

export function removeIds(
  previous: readonly string[],
  outgoing: ReadonlySet<string> | readonly string[],
): readonly string[] {
  const drop = outgoing instanceof Set ? outgoing : new Set(outgoing);
  const next = previous.filter((id) => !drop.has(id));
  return reuseIds(previous, next);
}

export function toggleId(
  previous: readonly string[],
  nodeId: string,
): readonly string[] {
  if (previous.includes(nodeId)) {
    return removeIds(previous, [nodeId]);
  }
  return addIds(previous, [nodeId]);
}
