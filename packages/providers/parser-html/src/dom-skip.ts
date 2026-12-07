const SKIP_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'iframe',
  'object',
  'embed',
]);

export function shouldSkipElement(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) {
    return true;
  }
  if (element.hasAttribute('hidden')) {
    return true;
  }
  if (element.getAttribute('aria-hidden') === 'true') {
    return true;
  }
  const style = element.getAttribute('style')?.toLowerCase() ?? '';
  if (style.includes('display:none') || style.includes('visibility:hidden')) {
    return true;
  }
  return false;
}

export function removeNonContentNodes(document: Document): void {
  for (const tag of SKIP_TAGS) {
    for (const node of [...document.querySelectorAll(tag)]) {
      node.remove();
    }
  }
  const hidden = document.querySelectorAll('[hidden],[aria-hidden="true"]');
  for (const node of [...hidden]) {
    node.remove();
  }
}
