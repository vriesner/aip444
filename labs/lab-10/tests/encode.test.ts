import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import {
  encodeBuffer,
  encodeFile,
  DataURIError,
  DataURISchema,
  MAX_MEDIA_BYTES,
  type DataURI,
  type MediaType,
} from '../src/index.js';

const EXTENSION_CASES: Array<{ ext: string; mediaType: MediaType }> = [
  { ext: 'png', mediaType: 'image/png' },
  { ext: 'jpg', mediaType: 'image/jpeg' },
  { ext: 'jpeg', mediaType: 'image/jpeg' },
  { ext: 'gif', mediaType: 'image/gif' },
  { ext: 'webp', mediaType: 'image/webp' },
  { ext: 'svg', mediaType: 'image/svg+xml' },
  { ext: 'mp3', mediaType: 'audio/mpeg' },
  { ext: 'wav', mediaType: 'audio/wav' },
  { ext: 'ogg', mediaType: 'audio/ogg' },
  { ext: 'mp4', mediaType: 'video/mp4' },
  { ext: 'webm', mediaType: 'video/webm' },
];

const SUPPORTED_MIME_TYPES: MediaType[] = EXTENSION_CASES.map((c) => c.mediaType);

const EXPECTED_CATEGORIES: Record<MediaType, 'image' | 'audio' | 'video'> = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/gif': 'image',
  'image/webp': 'image',
  'image/svg+xml': 'image',
  'audio/mpeg': 'audio',
  'audio/wav': 'audio',
  'audio/ogg': 'audio',
  'video/mp4': 'video',
  'video/webm': 'video',
};

const PNG_FIXTURE_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==';

const SVG_FIXTURE_B64 =
  'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxIiBoZWlnaHQ9IjEiPjx0aXRsZT5jYWbDqSDwn5CIPC90aXRsZT48cmVjdCB3aWR0aD0iMSIgaGVpZ2h0PSIxIiBmaWxsPSJibHVlIi8+PC9zdmc+Cg==';

function expectDataURI(
  actual: DataURI,
  expected: { mediaType: MediaType; base64: string; byteLength: number; raw: string },
): void {
  expect(actual.mediaType).toBe(expected.mediaType);
  expect(actual.base64).toBe(expected.base64);
  expect(actual.byteLength).toBe(expected.byteLength);
  expect(actual.raw).toBe(expected.raw);
  expect(actual.category).toBe(EXPECTED_CATEGORIES[expected.mediaType]);
  expect(() => DataURISchema.parse(actual)).not.toThrow();
}

describe('encodeBuffer', () => {
  it('exports the contract size limit of 1 MiB', () => {
    expect(MAX_MEDIA_BYTES).toBe(1_048_576);
  });

  it('accepts all supported MIME types', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    for (const mediaType of SUPPORTED_MIME_TYPES) {
      const result = encodeBuffer(bytes, mediaType);
      expectDataURI(result, {
        mediaType,
        base64: 'AAECAw==',
        byteLength: 4,
        raw: `data:${mediaType};base64,AAECAw==`,
      });
    }
  });

  it('produces known Base64 answers', () => {
    expectDataURI(encodeBuffer(Buffer.from([0, 1, 2, 3]), 'image/png'), {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });

    expectDataURI(encodeBuffer(Buffer.from('a'), 'image/png'), {
      mediaType: 'image/png',
      base64: 'YQ==',
      byteLength: 1,
      raw: 'data:image/png;base64,YQ==',
    });

    expectDataURI(encodeBuffer(Buffer.from('abc'), 'image/png'), {
      mediaType: 'image/png',
      base64: 'YWJj',
      byteLength: 3,
      raw: 'data:image/png;base64,YWJj',
    });
  });

  it('accepts a 1-byte payload', () => {
    expectDataURI(encodeBuffer(Buffer.from([255]), 'image/png'), {
      mediaType: 'image/png',
      base64: '/w==',
      byteLength: 1,
      raw: 'data:image/png;base64,/w==',
    });
  });

  it('accepts Buffer and Uint8Array inputs', () => {
    const buffer = Buffer.from([0, 1, 2, 3]);
    const uint8 = new Uint8Array([0, 1, 2, 3]);

    expectDataURI(encodeBuffer(buffer, 'image/png'), {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });

    expectDataURI(encodeBuffer(uint8, 'image/png'), {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });
  });

  it('uses only the requested Uint8Array subarray', () => {
    const full = new Uint8Array([9, 8, 7, 0, 1, 2, 3, 4, 5, 6]);
    const slice = full.subarray(3, 7);

    expectDataURI(encodeBuffer(slice, 'image/png'), {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });
  });

  it('rejects an empty Buffer', () => {
    expect(() => encodeBuffer(Buffer.alloc(0), 'image/png')).toThrow(DataURIError);
  });

  it('rejects an empty Uint8Array', () => {
    expect(() => encodeBuffer(new Uint8Array(0), 'image/png')).toThrow(DataURIError);
  });

  it('rejects an unsupported MIME type', () => {
    expect(() => encodeBuffer(Buffer.from([1]), 'application/octet-stream')).toThrow(
      DataURIError,
    );
  });

  it('accepts content exactly at the size limit', () => {
    const result = encodeBuffer(Buffer.alloc(1_048_576), 'image/png');
    expect(result.byteLength).toBe(1_048_576);
    expect(() => DataURISchema.parse(result)).not.toThrow();
  });

  it('rejects content over the size limit', () => {
    expect(() =>
      encodeBuffer(Buffer.alloc(1_048_576 + 1), 'image/png'),
    ).toThrow(DataURIError);
  });
});

describe('encodeFile', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'encode-file-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('maps every supported extension to the correct MIME type', async () => {
    const bytes = Buffer.from([0, 1, 2, 3]);

    for (const { ext, mediaType } of EXTENSION_CASES) {
      const filePath = join(tmpDir, `file.${ext}`);
      writeFileSync(filePath, bytes);

      const result = await encodeFile(filePath);
      expectDataURI(result, {
        mediaType,
        base64: 'AAECAw==',
        byteLength: 4,
        raw: `data:${mediaType};base64,AAECAw==`,
      });
    }
  });

  it('is case-insensitive for supported extensions', async () => {
    const cases = [
      { ext: 'PNG', mediaType: 'image/png' as const },
      { ext: 'JPG', mediaType: 'image/jpeg' as const },
      { ext: 'JPEG', mediaType: 'image/jpeg' as const },
    ];

    for (const { ext, mediaType } of cases) {
      const filePath = join(tmpDir, `file.${ext}`);
      writeFileSync(filePath, Buffer.from([0, 1, 2, 3]));

      const result = await encodeFile(filePath);
      expectDataURI(result, {
        mediaType,
        base64: 'AAECAw==',
        byteLength: 4,
        raw: `data:${mediaType};base64,AAECAw==`,
      });
    }
  });

  it('maps the uppercase final extension of a multi-dot filename', async () => {
    const filePath = join(tmpDir, 'archive.v2.final.PNG');
    writeFileSync(filePath, Buffer.from([0, 1, 2, 3]));

    const result = await encodeFile(filePath);

    expectDataURI(result, {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });
  });

  it('rejects an unsupported extension', async () => {
    await expect(encodeFile(resolve('tests/fixtures/bytes.bin'))).rejects.toThrow(
      DataURIError,
    );
  });

  it('rejects a missing extension', async () => {
    const filePath = join(tmpDir, 'noextension');
    writeFileSync(filePath, Buffer.from([1]));
    await expect(encodeFile(filePath)).rejects.toThrow(DataURIError);
  });

  it('rejects an empty file', async () => {
    const filePath = join(tmpDir, 'empty.png');
    writeFileSync(filePath, Buffer.alloc(0));
    await expect(encodeFile(filePath)).rejects.toThrow(DataURIError);
  });

  it('preserves bytes of a misnamed JPEG as PNG', async () => {
    const pseudoJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const filePath = join(tmpDir, 'photo.png');
    writeFileSync(filePath, pseudoJpeg);

    const result = await encodeFile(filePath);
    expectDataURI(result, {
      mediaType: 'image/png',
      base64: '/9j/4AAQ',
      byteLength: 6,
      raw: 'data:image/png;base64,/9j/4AAQ',
    });
  });

  it('encodes bytes.bin content when named with a supported extension', async () => {
    const bytes = Buffer.from([0, 255, 128, 10, 13, 65]);
    const filePath = join(tmpDir, 'x.png');
    writeFileSync(filePath, bytes);

    const result = await encodeFile(filePath);
    expectDataURI(result, {
      mediaType: 'image/png',
      base64: 'AP+ACg1B',
      byteLength: 6,
      raw: 'data:image/png;base64,AP+ACg1B',
    });
  });

  it('encodes the PNG fixture to its known Base64', async () => {
    const result = await encodeFile(resolve('tests/fixtures/test.png'));
    expectDataURI(result, {
      mediaType: 'image/png',
      base64: PNG_FIXTURE_B64,
      byteLength: 70,
      raw: `data:image/png;base64,${PNG_FIXTURE_B64}`,
    });
  });

  it('encodes the SVG fixture preserving café, emoji, and final newline', async () => {
    const result = await encodeFile(resolve('tests/fixtures/test.svg'));
    expectDataURI(result, {
      mediaType: 'image/svg+xml',
      base64: SVG_FIXTURE_B64,
      byteLength: 133,
      raw: `data:image/svg+xml;base64,${SVG_FIXTURE_B64}`,
    });

    const decoded = Buffer.from(result.base64, 'base64').toString('utf8');
    expect(decoded).toContain('café');
    expect(decoded).toContain('🐈');
    expect(decoded.endsWith('\n')).toBe(true);
  });

  it('works with paths containing spaces', async () => {
    const dirWithSpaces = join(tmpDir, 'folder with spaces');
    mkdirSync(dirWithSpaces);
    const filePath = join(dirWithSpaces, 'image.png');
    writeFileSync(filePath, Buffer.from([0, 1, 2, 3]));

    const result = await encodeFile(filePath);
    expectDataURI(result, {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });
  });

  it('accepts a file exactly at the size limit', async () => {
    const filePath = join(tmpDir, 'big.png');
    writeFileSync(filePath, Buffer.alloc(1_048_576));

    const result = await encodeFile(filePath);
    expect(result.byteLength).toBe(1_048_576);
    expect(() => DataURISchema.parse(result)).not.toThrow();
  });

  it('rejects a file over the size limit', async () => {
    const filePath = join(tmpDir, 'too-big.png');
    writeFileSync(filePath, Buffer.alloc(1_048_576 + 1));

    await expect(encodeFile(filePath)).rejects.toThrow(DataURIError);
  });

  it('preserves ordinary filesystem errors (ENOENT)', async () => {
    const err = await encodeFile(join(tmpDir, 'missing.png')).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(DataURIError);
    expect(err.code).toBe('ENOENT');
  });
});
