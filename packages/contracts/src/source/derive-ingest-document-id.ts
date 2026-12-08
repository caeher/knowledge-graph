import { hashContent } from '@caeher/knowledge-graph-graph-model';

const INGEST_DOCUMENT_ID_KIND = 'ingest-document' as const;

/** Identificador estable de un documento en un espacio de trabajo y URI de origen. */
export async function deriveIngestDocumentId(
  workspaceRoot: string,
  originUri: string,
): Promise<string> {
  return hashContent({
    kind: INGEST_DOCUMENT_ID_KIND,
    workspaceRoot,
    originUri,
  });
}
