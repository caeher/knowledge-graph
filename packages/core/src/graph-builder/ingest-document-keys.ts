/** Cuerpo del documento persistido junto a los metadatos de ingesta. */
export const INGEST_BODY_METADATA_KEY = 'content';

/** Huella del listado del source (checksum, mtime, tamaño) para evitar lecturas. */
export const SOURCE_FINGERPRINT_METADATA_KEY = 'sourceFingerprint';

/** Marca de baja lógica tras una sincronización que deja de ver el documento. */
export const REMOVED_DOCUMENT_STATUS = 'removed';

/** Checksum del documento la última vez que `graph.build()` persistió su evidencia. */
export const LAST_BUILT_CHECKSUM_METADATA_KEY = 'lastBuiltChecksum';

/** Metadato de nodo huérfano cuando la política es `mark`. */
export const ORPHAN_NODE_METADATA_KEY = 'orphan';

/** Atajo de tipo (`markdown`) cuando la ingesta usó la forma ergonómica. */
export const INGEST_TYPE_METADATA_KEY = 'ingestType';

export const INLINE_DOCUMENT_URI_PREFIX = 'kg://documents/';

/** Configuración y contenido con los que `buildStream()` terminó el documento. */
export const STREAM_BUILD_METADATA_KEY = 'streamBuild';
