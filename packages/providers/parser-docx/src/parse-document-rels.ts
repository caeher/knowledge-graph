import { childElements, find, parseXml } from './xml.js';

export type DocumentRelationshipMap = ReadonlyMap<string, string>;

export function parseDocumentRelationshipsXml(
  relsXml: string | undefined,
): DocumentRelationshipMap {
  if (relsXml === undefined) {
    return new Map();
  }
  const root = parseXml(relsXml, 'word/_rels/document.xml.rels');
  return new Map(
    childElements(find(root, 'Relationships'), 'Relationship').flatMap(
      ({ attributes: { Id, Target, Type } }) =>
        Id && Target && Type?.endsWith('/hyperlink')
          ? [[Id, Target] as const]
          : [],
    ),
  );
}
