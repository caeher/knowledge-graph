import { XMLParser } from 'fast-xml-parser';

export interface DocxCoreProperties {
  readonly title?: string | undefined;
  readonly creator?: string | undefined;
  readonly subject?: string | undefined;
  readonly description?: string | undefined;
  readonly keywords?: string | undefined;
  readonly created?: string | undefined;
  readonly modified?: string | undefined;
}

export function parseCorePropertiesXml(
  coreXml: string | undefined,
): DocxCoreProperties {
  if (coreXml === undefined || coreXml.trim() === '') {
    return {};
  }
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '',
    removeNSPrefix: true,
  });
  const root = parser.parse(coreXml) as Record<string, unknown>;
  const core = root.coreProperties as Record<string, unknown> | undefined;
  if (core === undefined) {
    return {};
  }
  return {
    title: readString(core.title),
    creator: readString(core.creator),
    subject: readString(core.subject),
    description: readString(core.description),
    keywords: readString(core.keywords),
    created: readString(core.created),
    modified: readString(core.modified),
  };
}

function readString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}
