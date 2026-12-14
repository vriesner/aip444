
import { open } from 'node:fs/promises';

import {
  DataURIError,
  MAX_MEDIA_BYTES,
  MediaTypeSchema,
  DataURISchema,
  getCategory,
  type DataURI,
  type MediaType,
} from './types.js';

/**
 * Parse and validate a Data URI.
 *
 * Require exact syntax, canonical standard Base64,
 * supported MIME type, and valid decoded size.
 */
export function parseDataURI(uri: string): DataURI {
  // Validate the exact Data URI structure.
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/]+={0,2})$/.exec(uri);

  if (!match) {
    throw new DataURIError('Invalid Data URI syntax.');
  }

  const mediaTypeString = match[1];
  const base64 = match[2];

  // Validate the MIME type.
  const mediaTypeResult = MediaTypeSchema.safeParse(mediaTypeString);

  if (!mediaTypeResult.success) {
    throw new DataURIError(
      `Unsupported MIME type: ${mediaTypeString}`,
    );
  }

  const mediaType: MediaType = mediaTypeResult.data;

  // Validate Base64 structure.
  // Valid Base64 must consist of complete four-character groups,
  // optionally followed by a correctly padded final group.
  const validBase64 =
    /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

  if (!validBase64.test(base64)) {
    throw new DataURIError('Invalid Base64 structure.');
  }

  // Decode the Base64 payload.
  const buffer = Buffer.from(base64, 'base64');

  // Reject empty decoded content.
  if (buffer.length === 0) {
    throw new DataURIError('Media content cannot be empty.');
  }

  // Enforce the decoded media size limit.
  if (buffer.length > MAX_MEDIA_BYTES) {
    throw new DataURIError(
      `Media exceeds the maximum size of ${MAX_MEDIA_BYTES} bytes.`,
    );
  }

  // Ensure the Base64 representation is canonical.
  // This also detects invalid padding bits and missing padding.
  if (buffer.toString('base64') !== base64) {
    throw new DataURIError('Base64 payload is not canonical.');
  }

  // Construct the parsed DataURI object.
  const result: DataURI = {
    mediaType,
    category: getCategory(mediaType),
    base64,
    raw: uri,
    byteLength: buffer.length,
  };

  // Validate the resulting object against the schema.
  return DataURISchema.parse(result);
}

/**
 * Decode a valid Data URI into a Buffer.
 */
export function decodeToBuffer(uri: string): Buffer {
  // Parse and validate before decoding.
  const parsed = parseDataURI(uri);

  return Buffer.from(parsed.base64, 'base64');
}

/**
 * Validate and decode a URI, then exclusively create the output file.
 *
 * Never overwrite an existing file.
 * Preserve ordinary filesystem errors.
 */
export async function decodeToFile(
  uri: string,
  outputPath: string,
): Promise<void> {
  // Validate the URI before creating the destination.
  const buffer = decodeToBuffer(uri);

  // Open with exclusive creation.
  // The 'wx' flag prevents overwriting existing files.
  const fileHandle = await open(outputPath, 'wx');

  try {
    // Write the decoded media bytes.
    await fileHandle.writeFile(buffer);
  } finally {
    // Always close the file handle.
    await fileHandle.close();
  }
}
