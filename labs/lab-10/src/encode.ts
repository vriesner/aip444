import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import {
  DataURIError,
  DataURISchema,
  EXTENSION_TO_MIME,
  MAX_MEDIA_BYTES,
  MediaTypeSchema,
  getCategory,
} from './types.js';
import type { DataURI, MediaType } from './types.js';

/** Resolve a MIME type from the final file extension (case-insensitive). */
function mimeFromExtension(filePath: string): MediaType {
  const ext = extname(filePath).slice(1).toLowerCase();
  // Map lookup is safe for names like "constructor" or "toString".
  const mime = EXTENSION_TO_MIME.get(ext);
  if (!mime) {
    throw new DataURIError(
      ext === ''
        ? `File "${filePath}" has no extension; cannot determine a media type.`
        : `Unsupported file extension ".${ext}" for "${filePath}".`,
    );
  }
  return mime;
}

/**
 * Read a media file and return a DataURI.
 *
 * Infer MIME type from the final extension, case-insensitively. Contents are
 * not identified or validated, and SVG content is not sanitized.
 * Throw DataURIError for unsupported extensions, empty files,
 * or content larger than MAX_MEDIA_BYTES.
 * Preserve ordinary filesystem errors.
 */
export async function encodeFile(filePath: string): Promise<DataURI> {
  const mimeType = mimeFromExtension(filePath);
  // Not caught: ENOENT/EACCES etc. propagate unchanged.
  const { size } = await stat(filePath);
  if (size > MAX_MEDIA_BYTES) {
    throw new DataURIError(
      `Content is ${size} bytes; the maximum is ${MAX_MEDIA_BYTES} bytes.`,
    );
  }
  const bytes = await readFile(filePath);
  return encodeBuffer(bytes, mimeType);
}

/**
 * Encode raw bytes using a supported MIME type.
 *
 * Throw DataURIError for unsupported MIME types, empty data,
 * or content larger than MAX_MEDIA_BYTES.
 * Encode only the supplied view when data is a Uint8Array slice.
 */
export function encodeBuffer(data: Buffer | Uint8Array, mimeType: string): DataURI {
  const parsedType = MediaTypeSchema.safeParse(mimeType);
  if (!parsedType.success) {
    throw new DataURIError(`Unsupported media type: "${mimeType}".`);
  }
  const mediaType = parsedType.data;

  const byteLength = data.byteLength;
  if (byteLength === 0) {
    throw new DataURIError('Cannot encode empty content.');
  }
  if (byteLength > MAX_MEDIA_BYTES) {
    throw new DataURIError(
      `Content is ${byteLength} bytes; the maximum is ${MAX_MEDIA_BYTES} bytes.`,
    );
  }

  // View over just this slice of the underlying ArrayBuffer (no copy).
  const base64 = Buffer.from(data.buffer, data.byteOffset, byteLength).toString('base64');

  return DataURISchema.parse({
    mediaType,
    category: getCategory(mediaType),
    base64,
    raw: `data:${mediaType};base64,${base64}`,
    byteLength,
  });
}