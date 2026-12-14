
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

import {
  DataURIError,
  MAX_MEDIA_BYTES,
  MediaTypeSchema,
  getCategory,
  type DataURI,
  type MediaType,
} from './types.js';

/**
 * Encode bytes into a DataURI object.
 */
export function encodeBuffer(
  data: Buffer | Uint8Array,
  mimeType: string,
): DataURI {
  // Validate the MIME type.
  const mediaTypeResult = MediaTypeSchema.safeParse(mimeType);

  if (!mediaTypeResult.success) {
    throw new DataURIError(`Unsupported MIME type: ${mimeType}`);
  }

  const mediaType: MediaType = mediaTypeResult.data;

  // Create a Buffer containing only the supplied byte view.
  const buffer = Buffer.from(
    data.buffer,
    data.byteOffset,
    data.byteLength,
  );

  // Reject empty content.
  if (buffer.length === 0) {
    throw new DataURIError('Media content cannot be empty.');
  }

  // Enforce the maximum decoded media size.
  if (buffer.length > MAX_MEDIA_BYTES) {
    throw new DataURIError(
      `Media exceeds the maximum size of ${MAX_MEDIA_BYTES} bytes.`,
    );
  }

  // Encode the bytes using standard Base64.
  const base64 = buffer.toString('base64');

  // Construct the complete Data URI.
  const raw = `data:${mediaType};base64,${base64}`;

  return {
    mediaType,
    category: getCategory(mediaType),
    base64,
    raw,
    byteLength: buffer.length,
  };
}

/**
 * Read a media file and return a DataURI.
 *
 * Infer MIME type from the final extension, case-insensitively.
 * Preserve ordinary filesystem errors.
 */
export async function encodeFile(
  filePath: string,
): Promise<DataURI> {
  // Extract the final file extension.
  const extension = extname(filePath)
    .slice(1)
    .toLowerCase();

  // Resolve the MIME type from the supported extensions.
  const extensionToMime = new Map<string, MediaType>([
    ['png', 'image/png'],
    ['jpg', 'image/jpeg'],
    ['jpeg', 'image/jpeg'],
    ['gif', 'image/gif'],
    ['webp', 'image/webp'],
    ['svg', 'image/svg+xml'],
    ['mp3', 'audio/mpeg'],
    ['wav', 'audio/wav'],
    ['ogg', 'audio/ogg'],
    ['mp4', 'video/mp4'],
    ['webm', 'video/webm'],
  ]);

  const mimeType = extensionToMime.get(extension);

  if (!mimeType) {
    throw new DataURIError(
      `Unsupported or missing file extension: ${extension || '(none)'}`,
    );
  }

  // Read the file. Filesystem errors are intentionally preserved.
  const fileData = await readFile(filePath);

  // Delegate validation and encoding to encodeBuffer.
  return encodeBuffer(fileData, mimeType);
}
