import { find, parseXml, textOf } from './xml.js';

const PROPERTIES = [
  'title',
  'creator',
  'subject',
  'description',
  'keywords',
  'created',
  'modified',
] as const;

export type DocxCoreProperties = Partial<
  Record<(typeof PROPERTIES)[number], string>
>;

export function parseCorePropertiesXml(
  coreXml: string | undefined,
): DocxCoreProperties {
  if (coreXml === undefined) {
    return {};
  }
  const core = find(parseXml(coreXml, 'docProps/core.xml'), 'coreProperties');
  return Object.fromEntries(
    PROPERTIES.map((name) => [name, textOf(find(core, name)).trim()]).filter(
      ([, value]) => value !== '',
    ),
  );
}
