import type { DataURI } from './types.js';

/**
 * Parse the exact URI form specified in CONTRACT.md.
 *
 * Validate canonical Base64, supported MIME type, and decoded size.
 * Return consistent components, including the decoded byte count.
 * Throw DataURIError for invalid input.
 */
export function parseDataURI(uri: string): DataURI {
  throw new Error('Not implemented');
}

/**
 * Decode a valid Data URI to bytes.
 * Throw DataURIError if the URI is invalid.
 */
export function decodeToBuffer(uri: string): Buffer {
  throw new Error('Not implemented');
}

/**
 * Validate and decode a URI, then exclusively create the output file.
 *
 * Never overwrite an existing file.
 * Do not infer MIME type from outputPath.
 * Do not create missing parent directories.
 * Throw DataURIError if invalid; preserve filesystem errors otherwise.
 */
export async function decodeToFile(uri: string, outputPath: string): Promise<void> {
  throw new Error('Not implemented');
}