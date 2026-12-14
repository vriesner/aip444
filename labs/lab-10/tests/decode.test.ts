import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  existsSync,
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
  getCategory,
  type DataURI,
  type MediaType,
} from '../src/index.js';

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
  expect(actual.category).toBe(getCategory(expected.mediaType));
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

  it('rejects invalid alphabet characters', () => {
    expect(() => parseDataURI('data:image/png;base64,YQ!!')).toThrow(DataURIError);
  });

  it('rejects an empty payload', () => {
    expect(() => parseDataURI('data:image/png;base64,')).toThrow(DataURIError);
  });

  it('accepts a payload exactly at the size limit', () => {
    const big = Buffer.alloc(MAX_MEDIA_BYTES);
    const raw = `data:image/png;base64,${big.toString('base64')}`;
    const result = parseDataURI(raw);
    expect(result.byteLength).toBe(MAX_MEDIA_BYTES);
    expect(() => DataURISchema.parse(result)).not.toThrow();
  });

  it('rejects a payload over the size limit', () => {
    const tooBig = Buffer.alloc(MAX_MEDIA_BYTES + 1);
    const raw = `data:image/png;base64,${tooBig.toString('base64')}`;
    expect(() => parseDataURI(raw)).toThrow(DataURIError);
  });
});

describe('decodeToBuffer', () => {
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

  it('does not create a destination when the URI is invalid', async () => {
    const outputPath = join(tmpDir, 'should-not-exist.png');
    const err = await decodeToFile('data:image/png;base64,', outputPath).catch((e) => e);

    expect(err).toBeInstanceOf(DataURIError);
    expect(existsSync(outputPath)).toBe(false);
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
