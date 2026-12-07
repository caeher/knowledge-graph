export interface WikilinkTargetParts {
  readonly target: string;
  readonly label?: string | undefined;
  readonly heading?: string | undefined;
  readonly blockRef?: string | undefined;
}

export function parseWikilinkTarget(raw: string): WikilinkTargetParts {
  const trimmed = raw.trim();
  const pipeIndex = trimmed.indexOf('|');
  const targetPart =
    pipeIndex >= 0 ? trimmed.slice(0, pipeIndex).trim() : trimmed;
  const label =
    pipeIndex >= 0 ? trimmed.slice(pipeIndex + 1).trim() : undefined;

  const hashIndex = targetPart.indexOf('#');
  if (hashIndex < 0) {
    return {
      target: targetPart,
      label: label === '' ? undefined : label,
    };
  }

  const target = targetPart.slice(0, hashIndex).trim();
  const fragment = targetPart.slice(hashIndex + 1).trim();
  if (fragment.startsWith('^')) {
    return {
      target,
      label: label === '' ? undefined : label,
      blockRef: fragment.slice(1),
    };
  }
  return {
    target,
    label: label === '' ? undefined : label,
    heading: fragment === '' ? undefined : fragment,
  };
}
