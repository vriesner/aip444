import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
  lstatSync,
  symlinkSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import {
  parseDataURI,
  decodeToBuffer,
  decodeToFile,
  encodeBuffer,
  encodeFile,
  DataURIError,
  DataURISchema,
  MAX_MEDIA_BYTES,
  type DataURI,
  type MediaType,
} from '../src/index.js';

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

describe('parseDataURI', () => {
  it('parses known Base64 answers', () => {
    expectDataURI(parseDataURI('data:image/png;base64,AAECAw=='), {
      mediaType: 'image/png',
      base64: 'AAECAw==',
      byteLength: 4,
      raw: 'data:image/png;base64,AAECAw==',
    });

    expectDataURI(parseDataURI('data:image/png;base64,YQ=='), {
      mediaType: 'image/png',
      base64: 'YQ==',
      byteLength: 1,
      raw: 'data:image/png;base64,YQ==',
    });

    expectDataURI(parseDataURI('data:image/png;base64,YWJj'), {
      mediaType: 'image/png',
      base64: 'YWJj',
      byteLength: 3,
      raw: 'data:image/png;base64,YWJj',
    });
  });

  it('accepts audio/mpeg and video/mp4 URIs', () => {
    for (const mediaType of ['audio/mpeg', 'video/mp4'] as const) {
      const raw = `data:${mediaType};base64,YQ==`;
      expectDataURI(parseDataURI(raw), {
        mediaType,
        base64: 'YQ==',
        byteLength: 1,
        raw,
      });
    }
  });

  it('accepts a 1-byte payload', () => {
    expectDataURI(parseDataURI('data:image/png;base64,/w=='), {
      mediaType: 'image/png',
      base64: '/w==',
      byteLength: 1,
      raw: 'data:image/png;base64,/w==',
    });
  });

  it('parses the PNG fixture URI back to the fixture bytes', () => {
    const raw = `data:image/png;base64,${PNG_FIXTURE_B64}`;
    const result = parseDataURI(raw);

    expectDataURI(result, {
      mediaType: 'image/png',
      base64: PNG_FIXTURE_B64,
      byteLength: 70,
      raw,
    });

    expect(Buffer.from(result.base64, 'base64')).toEqual(
      readFileSync(resolve('tests/fixtures/test.png')),
    );
  });

  it('parses the SVG fixture URI preserving café, emoji, and final newline', () => {
    const raw = `data:image/svg+xml;base64,${SVG_FIXTURE_B64}`;
    const result = parseDataURI(raw);

    expectDataURI(result, {
      mediaType: 'image/svg+xml',
      base64: SVG_FIXTURE_B64,
      byteLength: 133,
      raw,
    });

    const decoded = Buffer.from(result.base64, 'base64').toString('utf8');
    expect(decoded).toContain('café');
    expect(decoded).toContain('🐈');
    expect(decoded.endsWith('\n')).toBe(true);
  });

  it('rejects an uppercase data: prefix', () => {
    expect(() => parseDataURI('DATA:image/png;base64,YQ==')).toThrow(DataURIError);
  });

  it('rejects an uppercase MIME type', () => {
    expect(() => parseDataURI('data:IMAGE/PNG;base64,YQ==')).toThrow(DataURIError);
  });

  it('rejects a missing data: prefix', () => {
    expect(() => parseDataURI('image/png;base64,YQ==')).toThrow(DataURIError);
  });

  it('rejects a missing ;base64 marker', () => {
    expect(() => parseDataURI('data:image/png,YQ==')).toThrow(DataURIError);
  });

  it('rejects an uppercase ;BASE64 marker', () => {
    expect(() => parseDataURI('data:image/png;BASE64,YQ==')).toThrow(DataURIError);
  });

  it('rejects extra parameters', () => {
    expect(() =>
      parseDataURI('data:image/png;charset=utf-8;base64,YQ=='),
    ).toThrow(DataURIError);
  });

  it('rejects an omitted MIME type', () => {
    expect(() => parseDataURI('data:;base64,YQ==')).toThrow(DataURIError);
  });

  it('rejects a non-Base64 Data URI', () => {
    expect(() => parseDataURI('data:image/png,plain')).toThrow(DataURIError);
  });

  it('rejects an unsupported MIME type in valid syntax', () => {
    expect(() =>
      parseDataURI('data:application/octet-stream;base64,YQ=='),
    ).toThrow(DataURIError);
  });

  it('rejects whitespace in the payload', () => {
    expect(() => parseDataURI('data:image/png;base64,YQ ==')).toThrow(DataURIError);
  });

  it('rejects URL-safe Base64 characters', () => {
    expect(() => parseDataURI('data:image/png;base64,Y_-_')).toThrow(DataURIError);
  });

  it('rejects missing required padding', () => {
    expect(() => parseDataURI('data:image/png;base64,YQ')).toThrow(DataURIError);
  });

  it('rejects excess padding', () => {
    expect(() => parseDataURI('data:image/png;base64,YQ===')).toThrow(DataURIError);
  });

  it('rejects misplaced padding', () => {
    expect(() => parseDataURI('data:image/png;base64,Y=Q=')).toThrow(DataURIError);
  });

  it('rejects non-canonical padding bits (YR==)', () => {
    expect(() => parseDataURI('data:image/png;base64,YR==')).toThrow(DataURIError);
  });

  it('rejects noncanonical padding bits in a two-byte payload', () => {
    expect(() => parseDataURI('data:image/png;base64,YWJ=')).toThrow(DataURIError);
  });

  it('rejects Base64 payloads whose length is one modulo four', () => {
    expect(() => parseDataURI('data:image/png;base64,YQQQQ')).toThrow(DataURIError);
  });

  it('rejects invalid alphabet characters', () => {
    expect(() => parseDataURI('data:image/png;base64,YQ!!')).toThrow(DataURIError);
  });

  it('rejects an empty payload', () => {
    expect(() => parseDataURI('data:image/png;base64,')).toThrow(DataURIError);
  });

  it('accepts a payload exactly at the size limit', () => {
    expect(MAX_MEDIA_BYTES).toBe(1_048_576);
    const big = Buffer.alloc(1_048_576);
    const raw = `data:image/png;base64,${big.toString('base64')}`;
    const result = parseDataURI(raw);
    expect(result.byteLength).toBe(1_048_576);
    expect(() => DataURISchema.parse(result)).not.toThrow();
  });

  it('rejects a payload over the size limit', () => {
    const tooBig = Buffer.alloc(1_048_576 + 1);
    const raw = `data:image/png;base64,${tooBig.toString('base64')}`;
    expect(() => parseDataURI(raw)).toThrow(DataURIError);
  });

  it('throws DataURIError, not RangeError, for a 10,000,000-character payload', () => {
    const uri = `data:image/png;base64,${'A'.repeat(10_000_000)}`;
    let error: unknown;
    try {
      parseDataURI(uri);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(DataURIError);
    expect(error).not.toBeInstanceOf(RangeError);
  });
});

describe('decodeToBuffer', () => {
  it('rejects an invalid URI with DataURIError', () => {
    expect(() => decodeToBuffer('data:image/png;base64,YQ')).toThrow(DataURIError);
  });

  it('rejects an oversized URI with DataURIError', () => {
    const payload = Buffer.alloc(1_048_576 + 1).toString('base64');
    expect(() => decodeToBuffer(`data:image/png;base64,${payload}`)).toThrow(DataURIError);
  });

  it('decodes known URIs to the original bytes', () => {
    expect(decodeToBuffer('data:image/png;base64,AAECAw==')).toEqual(
      Buffer.from([0, 1, 2, 3]),
    );
    expect(decodeToBuffer('data:image/png;base64,YQ==')).toEqual(Buffer.from('a'));
    expect(decodeToBuffer('data:image/png;base64,YWJj')).toEqual(Buffer.from('abc'));
  });

  it('round-trips encodeBuffer output', () => {
    const original = Buffer.from([0, 255, 128, 10, 13, 65]);
    const encoded = encodeBuffer(original, 'audio/ogg');
    expect(decodeToBuffer(encoded.raw)).toEqual(original);
  });

  it('round-trips fixture files', async () => {
    const pngEncoded = await encodeFile(resolve('tests/fixtures/test.png'));
    expect(decodeToBuffer(pngEncoded.raw)).toEqual(
      readFileSync(resolve('tests/fixtures/test.png')),
    );

    const svgEncoded = await encodeFile(resolve('tests/fixtures/test.svg'));
    expect(decodeToBuffer(svgEncoded.raw)).toEqual(
      readFileSync(resolve('tests/fixtures/test.svg')),
    );
  });
});

describe('decodeToFile', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'decode-file-test-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  const sampleURI = 'data:image/png;base64,AAECAw==';
  const sampleBytes = Buffer.from([0, 1, 2, 3]);

  it('writes decoded bytes to a new file', async () => {
    const outputPath = join(tmpDir, 'out.png');
    await decodeToFile(sampleURI, outputPath);
    expect(readFileSync(outputPath)).toEqual(sampleBytes);
  });

  it('preserves every byte from a nonzero-offset subarray through file decoding', async () => {
    const backing = new Uint8Array(258);
    backing[0] = 0xaa;
    backing[257] = 0xbb;
    for (let value = 0; value < 256; value += 1) {
      backing[value + 1] = value;
    }
    const view = backing.subarray(1, 257);
    const encoded = encodeBuffer(view, 'image/png');
    const expectedBase64 =
      'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0+P0BBQkNERUZHSElKS0xNTk9QUVJTVFVWV1hZWltcXV5fYGFiY2RlZmdoaWprbG1ub3BxcnN0dXZ3eHl6e3x9fn+AgYKDhIWGh4iJiouMjY6PkJGSk5SVlpeYmZqbnJ2en6ChoqOkpaanqKmqq6ytrq+wsbKztLW2t7i5uru8vb6/wMHCw8TFxsfIycrLzM3Oz9DR0tPU1dbX2Nna29zd3t/g4eLj5OXm5+jp6uvs7e7v8PHy8/T19vf4+fr7/P3+/w==';
    const original = Buffer.from(Array.from({ length: 256 }, (_, value) => value));
    const outputPath = join(tmpDir, 'all-byte-values.png');

    expect(encoded.base64).toBe(expectedBase64);
    expect(encoded.raw).toBe(`data:image/png;base64,${expectedBase64}`);
    await decodeToFile(encoded.raw, outputPath);
    expect(readFileSync(outputPath)).toEqual(original);
  });

  it('writes exactly MAX_MEDIA_BYTES when decoding a URI at the size limit', async () => {
    const original = Buffer.alloc(1_048_576);
    original[0] = 0xff;
    original[1_048_576 - 1] = 0x80;
    const uri = `data:image/png;base64,${original.toString('base64')}`;
    const outputPath = join(tmpDir, 'at-limit.png');

    await decodeToFile(uri, outputPath);

    const written = readFileSync(outputPath);
    expect(written.byteLength).toBe(1_048_576);
    expect(written).toEqual(original);
  });

  it('rejects MAX_MEDIA_BYTES + 1 without creating the destination', async () => {
    const tooBig = Buffer.alloc(1_048_576 + 1);
    const uri = `data:image/png;base64,${tooBig.toString('base64')}`;
    const outputPath = join(tmpDir, 'over-limit.png');

    await expect(decodeToFile(uri, outputPath)).rejects.toBeInstanceOf(DataURIError);
    expect(existsSync(outputPath)).toBe(false);
  });

  it('does not overwrite an existing file and leaves it unchanged', async () => {
    const outputPath = join(tmpDir, 'existing.png');
    const sentinel = Buffer.from('original-content');
    writeFileSync(outputPath, sentinel);

    const err = await decodeToFile(sampleURI, outputPath).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(DataURIError);
    expect(err.code).toBe('EEXIST');
    expect(readFileSync(outputPath)).toEqual(sentinel);
  });

  it.skipIf(process.platform === 'win32')('rejects a dangling destination symlink without creating its target', async () => {
    const targetPath = join(tmpDir, 'missing-target.png');
    const outputPath = join(tmpDir, 'dangling-link.png');
    symlinkSync(targetPath, outputPath);

    const err = await decodeToFile(sampleURI, outputPath).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(DataURIError);
    expect(err.code).toBe('EEXIST');
    expect(existsSync(targetPath)).toBe(false);
    expect(lstatSync(outputPath).isSymbolicLink()).toBe(true);
  });

  it('does not create a destination when the URI is invalid', async () => {
    const outputPath = join(tmpDir, 'should-not-exist.png');
    const err = await decodeToFile('data:image/png;base64,', outputPath).catch((e) => e);

    expect(err).toBeInstanceOf(DataURIError);
    expect(existsSync(outputPath)).toBe(false);
  });

  it('leaves an existing destination unchanged when the URI is invalid', async () => {
    const outputPath = join(tmpDir, 'existing-invalid-uri.png');
    const original = Buffer.from('original destination bytes');
    writeFileSync(outputPath, original);

    await expect(
      decodeToFile('data:image/png;base64,YQ', outputPath),
    ).rejects.toBeInstanceOf(DataURIError);
    expect(readFileSync(outputPath)).toEqual(original);
  });

  it('preserves ENOENT when the parent directory is missing and does not create it', async () => {
    const outputPath = join(tmpDir, 'missing-dir', 'out.png');
    const err = await decodeToFile(sampleURI, outputPath).catch((e) => e);

    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(DataURIError);
    expect(err.code).toBe('ENOENT');
    expect(existsSync(join(tmpDir, 'missing-dir'))).toBe(false);
  });
});
