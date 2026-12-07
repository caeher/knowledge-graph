/** Cuerpo del documento persistido junto a los metadatos de ingesta. */
export const INGEST_BODY_METADATA_KEY = 'content';

/** Huella del listado del source (checksum, mtime, tamaño) para evitar lecturas. */
export const SOURCE_FINGERPRINT_METADATA_KEY = 'sourceFingerprint';

/** Marca de baja lógica tras una sincronización que deja de ver el documento. */
export const REMOVED_DOCUMENT_STATUS = 'removed';

/** Atajo de tipo (`markdown`) cuando la ingesta usó la forma ergonómica. */
export const INGEST_TYPE_METADATA_KEY = 'ingestType';

export const INLINE_DOCUMENT_URI_PREFIX = 'kg://documents/';
