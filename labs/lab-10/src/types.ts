import { z } from 'zod';

/** Maximum decoded media size, in bytes (1 MiB). */
export const MAX_MEDIA_BYTES = 1_048_576;

/** Invalid media data or an unsupported media type/extension. */
export class DataURIError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataURIError';
  }
}

/** All MIME types supported by this library. */
export const MediaTypeSchema = z.enum([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'video/mp4',
  'video/webm',
]);

export type MediaType = z.infer<typeof MediaTypeSchema>;

/** The three supported media categories. */
export const MediaCategorySchema = z.enum(['image', 'audio', 'video']);

export type MediaCategory = z.infer<typeof MediaCategorySchema>;

/** Structural validation for a parsed Data URI. */
export const DataURISchema = z.object({
  mediaType: MediaTypeSchema,
  category: MediaCategorySchema,
  base64: z.string().min(1),
  raw: z.string().startsWith('data:'),
  byteLength: z.number().int().min(1).max(MAX_MEDIA_BYTES),
});

export type DataURI = z.infer<typeof DataURISchema>;

/** File extensions without the leading dot. */
export const EXTENSION_TO_MIME: ReadonlyMap<string, MediaType> = new Map<string, MediaType>([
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

/** Extract the category from a supported MIME type. */
export function getCategory(mimeType: MediaType): MediaCategory {
  return MediaCategorySchema.parse(mimeType.split('/')[0]);
}