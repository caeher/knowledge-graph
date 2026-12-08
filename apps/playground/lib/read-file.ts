import type { UploadedDocument } from '@/lib/api-types';

const DOCUMENT_TYPES: Record<string, { mimeType: string; binary?: true }> = {
  md: { mimeType: 'text/markdown' },
  markdown: { mimeType: 'text/markdown' },
  txt: { mimeType: 'text/plain' },
  html: { mimeType: 'text/html' },
  htm: { mimeType: 'text/html' },
  pdf: { mimeType: 'application/pdf', binary: true },
  docx: {
    mimeType:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    binary: true,
  },
};

export const DOCUMENT_ACCEPT = Object.keys(DOCUMENT_TYPES)
  .map((extension) => `.${extension}`)
  .join(',');

const extensionOf = (name: string): string =>
  name.split('.').pop()?.toLowerCase() ?? '';

/** `undefined` si el formato no se admite. */
export async function readDocument(
  file: File,
): Promise<UploadedDocument | undefined> {
  const type = DOCUMENT_TYPES[extensionOf(file.name)];
  if (type === undefined) {
    return undefined;
  }
  const { name } = file;
  const { mimeType } = type;
  if (type.binary !== true) {
    return { name, mimeType, content: await file.text() };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let content = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    content += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return { name, mimeType, content, encoding: 'binary' };
}

const GRAPH_FORMATS = ['json', 'jsonl', 'graphml', 'gexf'];

export const GRAPH_ACCEPT = GRAPH_FORMATS.map((format) => `.${format}`).join(
  ',',
);

export function graphFormat(name: string): string | undefined {
  const extension = extensionOf(name);
  return GRAPH_FORMATS.includes(extension) ? extension : undefined;
}
