import 'server-only';

import {
  exportSnapshotToJson,
  KnowledgeGraphValidationError,
} from '@caeher/knowledge-graph-contracts';
import type { KnowledgeGraph } from '@caeher/knowledge-graph';
import {
  exportGexf,
  importGexf,
} from '@caeher/knowledge-graph-serializer-gexf';
import {
  exportGraphml,
  importGraphml,
} from '@caeher/knowledge-graph-serializer-graphml';

export const EXPORT_FORMATS = {
  json: { extension: 'json', mimeType: 'application/json' },
  jsonl: { extension: 'jsonl', mimeType: 'application/x-ndjson' },
  graphml: { extension: 'graphml', mimeType: 'application/xml' },
  gexf: { extension: 'gexf', mimeType: 'application/xml' },
} as const;

export type ExportFormat = keyof typeof EXPORT_FORMATS;

export function assertFormat(value: string): ExportFormat {
  if (!Object.hasOwn(EXPORT_FORMATS, value)) {
    throw new KnowledgeGraphValidationError([
      {
        path: 'format',
        reason: `Use ${Object.keys(EXPORT_FORMATS).join(', ')}.`,
      },
    ]);
  }
  return value as ExportFormat;
}

export async function exportGraph(
  graph: KnowledgeGraph,
  format: ExportFormat,
): Promise<string> {
  switch (format) {
    case 'json':
    case 'jsonl': {
      const { body } = await graph.export({ format });
      if (typeof body === 'string') {
        return body;
      }
      let text = '';
      for await (const part of body) {
        text += part;
      }
      return text;
    }
    case 'graphml':
      return exportGraphml(await graph.snapshot()).xml;
    case 'gexf':
      return exportGexf(await graph.snapshot()).xml;
    default: {
      const _exhaustive: never = format;
      return _exhaustive;
    }
  }
}

export async function importGraph(
  graph: KnowledgeGraph,
  format: ExportFormat,
  content: string,
  mode: 'merge' | 'replace',
): Promise<void> {
  const snapshot =
    format === 'graphml'
      ? importGraphml(content)
      : format === 'gexf'
        ? importGexf(content).snapshot
        : undefined;
  if (snapshot === undefined) {
    await graph.import(content, { format: format as 'json' | 'jsonl', mode });
  } else {
    await graph.import(exportSnapshotToJson(snapshot).body, {
      format: 'json',
      mode,
    });
  }
}
