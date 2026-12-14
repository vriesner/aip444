import { writeFile } from 'node:fs/promises';
import {
  DataURIError,
  DataURISchema,
  MAX_MEDIA_BYTES,
  MediaTypeSchema,
  getCategory,
} from './types.js';
import type { DataURI } from './types.js';

const PREFIX = 'data:';
const MARKER = ';base64,';

/** Standard Base64 alphabet with up to two trailing padding characters. */
const BASE64_STRUCTURE = /^[A-Za-z0-9+/]*={0,2}$/;
const MAX_BASE64_LENGTH = Math.ceil(MAX_MEDIA_BYTES / 3) * 4;

/** Validate canonical Base64 and return the decoded bytes. */
function decodeStrictBase64(payload: string): Buffer {
  if (payload.length === 0) {
    throw new DataURIError('Data URI payload is empty.');
  }
  if (payload.length > MAX_BASE64_LENGTH) {
    throw new DataURIError(`Decoded content exceeds the maximum of ${MAX_MEDIA_BYTES} bytes.`);
  }
  if (payload.length % 4 !== 0 || !BASE64_STRUCTURE.test(payload)) {
    throw new DataURIError(
      'Payload is not canonical standard Base64 (check alphabet, whitespace, and padding).',
    );
  }
  const bytes = Buffer.from(payload, 'base64');
  // Rejects non-zero padding bits (e.g. "YR==" re-encodes to "YQ==").
  if (bytes.toString('base64') !== payload) {
    throw new DataURIError('Base64 payload has non-canonical padding bits.');
  }
  return bytes;
}

/** Parse + validate once, returning both the object and the decoded bytes. */
function parseAndDecode(uri: string): { data: DataURI; bytes: Buffer } {
  if (!uri.startsWith(PREFIX)) {
    throw new DataURIError('Data URI must start with lowercase "data:".');
  }
  const rest = uri.slice(PREFIX.length);

  const markerIndex = rest.indexOf(MARKER);
  if (markerIndex === -1) {
    throw new DataURIError('Data URI must contain ";base64," (non-Base64 URIs are unsupported).');
  }
  const mime = rest.slice(0, markerIndex);
  const payload = rest.slice(markerIndex + MARKER.length);

  if (mime === '') {
    throw new DataURIError('Data URI is missing a media type.');
  }
  const parsedType = MediaTypeSchema.safeParse(mime);
  if (!parsedType.success) {
    // Also covers extra parameters (e.g. "image/png;charset=utf-8") and uppercase.
    throw new DataURIError(`Unsupported or malformed media type: "${mime}".`);
  }
  const mediaType = parsedType.data;

  const bytes = decodeStrictBase64(payload);
  if (bytes.length === 0) {
    throw new DataURIError('Decoded content is empty.');
  }
  if (bytes.length > MAX_MEDIA_BYTES) {
    throw new DataURIError(
      `Decoded content is ${bytes.length} bytes; the maximum is ${MAX_MEDIA_BYTES} bytes.`,
    );
  }

  const data = DataURISchema.parse({
    mediaType,
    category: getCategory(mediaType),
    base64: payload,
    raw: uri,
    byteLength: bytes.length,
  });
  return { data, bytes };
}

/**
 * Parse the exact URI form specified in CONTRACT.md.
 *
 * Validate canonical Base64, supported MIME type, and decoded size.
 * Return consistent components, including the decoded byte count.
 * Throw DataURIError for invalid input.
 */
export function parseDataURI(uri: string): DataURI {
  return parseAndDecode(uri).data;
}

/**
 * Decode a valid Data URI to bytes.
 * Throw DataURIError if the URI is invalid.
 */
export function decodeToBuffer(uri: string): Buffer {
  return parseAndDecode(uri).bytes;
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
  const { bytes } = parseAndDecode(uri); // validate before touching the filesystem
  // 'wx' = create exclusively; fails with EEXIST atomically if the path exists.
  await writeFile(outputPath, bytes, { flag: 'wx' });
}