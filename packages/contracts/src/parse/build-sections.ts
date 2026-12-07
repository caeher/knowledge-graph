import type { ParsedHeadingBlock, ParsedSection } from './parse-types.js';

/** Jerarquía de secciones; cada una termina donde empieza el siguiente encabezado. */
export function buildSectionsFromHeadings(
  headings: readonly ParsedHeadingBlock[],
  sourceLength: number,
): ParsedSection[] {
  if (headings.length === 0) {
    return [];
  }

  const sections: ParsedSection[] = [];
  const stack: { readonly id: string; readonly level: number }[] = [];
  const childIds = new Map<string, string[]>();

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index]!;
    const nextHeading = headings[index + 1];
    const rangeEnd = nextHeading?.range.start ?? sourceLength;

    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      if (top.level < heading.depth) {
        break;
      }
      stack.pop();
    }

    const parentId = stack.length > 0 ? stack[stack.length - 1]!.id : undefined;
    const section: ParsedSection = {
      id: heading.sectionId,
      title: heading.text,
      level: heading.depth,
      headingBlockId: heading.id,
      range: { start: heading.range.start, end: rangeEnd },
      parentId,
      childIds: [],
    };

    if (parentId !== undefined) {
      const siblings = childIds.get(parentId) ?? [];
      siblings.push(section.id);
      childIds.set(parentId, siblings);
    }

    sections.push(section);
    stack.push({ id: section.id, level: heading.depth });
  }

  return sections.map((section) => ({
    ...section,
    childIds: childIds.get(section.id) ?? [],
  }));
}
