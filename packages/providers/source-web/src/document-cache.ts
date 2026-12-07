import type { SourceDocumentPayload } from '@knowledge-graph/contracts';

export interface CachedRemoteDocument {
  readonly payload: SourceDocumentPayload;
  readonly etag?: string | undefined;
  readonly lastModified?: string | undefined;
}

export class SourceDocumentCache {
  private readonly byUri = new Map<string, CachedRemoteDocument>();

  remember(uri: string, cached: CachedRemoteDocument): void {
    this.byUri.set(uri, cached);
  }

  get(uri: string): CachedRemoteDocument | undefined {
    return this.byUri.get(uri);
  }
}
