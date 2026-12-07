export function formatValidationPath(
  path: readonly PropertyKey[] | undefined,
): string {
  if (path === undefined || path.length === 0) {
    return '';
  }

  let formatted = '';
  for (const segment of path) {
    if (typeof segment === 'number') {
      formatted += `[${String(segment)}]`;
      continue;
    }

    const key =
      typeof segment === 'symbol'
        ? (segment.description ?? segment.toString())
        : String(segment);

    formatted += formatted.length === 0 ? key : `.${key}`;
  }

  return formatted;
}
