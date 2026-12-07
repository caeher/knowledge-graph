const SKIP_TAGS: ReadonlySet<string> = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'svg',
  'iframe',
  'object',
  'embed',
  'canvas',
  'audio',
  'video',
  'select',
  'textarea',
  'button',
  'datalist',
]);

const HIDDEN_STYLE =
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i;

export function shouldSkipElement(element: Element): boolean {
  return (
    SKIP_TAGS.has(element.tagName.toLowerCase()) ||
    element.hasAttribute('hidden') ||
    element.getAttribute('aria-hidden') === 'true' ||
    HIDDEN_STYLE.test(element.getAttribute('style') ?? '')
  );
}

export function removeNonContentNodes(document: Document): void {
  const selector = [
    ...SKIP_TAGS,
    '[hidden]',
    '[aria-hidden]',
    '[style]',
  ].join();
  for (const element of [...document.querySelectorAll(selector)]) {
    if (shouldSkipElement(element)) {
      element.remove();
    }
  }
}
