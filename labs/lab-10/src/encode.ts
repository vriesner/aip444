import type { DataURI } from './types.js';

/**
 * Read a media file and return a DataURI.
 *
 * Infer MIME type from the final extension, case-insensitively.
 * Throw DataURIError for unsupported extensions, empty files,
 * or content larger than MAX_MEDIA_BYTES.
 * Preserve ordinary filesystem errors.
 */
export async function encodeFile(filePath: string): Promise<DataURI> {
  throw new Error('Not implemented');
}

/**
 * Encode raw bytes using a supported MIME type.
 *
 * Throw DataURIError for unsupported MIME types, empty data,
 * or content larger than MAX_MEDIA_BYTES.
 * Encode only the supplied view when data is a Uint8Array slice.
 */
export function encodeBuffer(data: Buffer | Uint8Array, mimeType: string): DataURI {
  throw new Error('Not implemented');
}