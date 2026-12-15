import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomBytes } from 'node:crypto';

const CLI = 'src/cli.ts';

function run(args: string[]) {
  return spawnSync(process.execPath, ['--import', 'tsx', CLI, ...args], {
    encoding: 'utf8',
    shell: false,
    maxBuffer: 16 * 1024 * 1024,
  });
}

function sha256Hex(data: Buffer | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function dataURI(mediaType: string, bytes: Buffer | Uint8Array): string {
  return `data:${mediaType};base64,${Buffer.from(bytes).toString('base64')}`;
}

describe('CLI help / usage', () => {
  it('--help prints usage to stdout and exits 0', () => {
    const r = run(['--help']);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^usage/i);
    expect(r.stderr).toBe('');
  });

  it('--help with an extra operand prints usage to stderr and exits 1', () => {
    const r = run(['--help', 'foo']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });

  it('no arguments prints usage to stderr and exits 1', () => {
    const r = run([]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });

  it('unknown command prints usage to stderr and exits 1', () => {
    const r = run(['frobnicate']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });

  it('encode missing operand prints usage to stderr and exits 1', () => {
    const r = run(['encode']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });

  it('inspect missing operand prints usage to stderr and exits 1', () => {
    const r = run(['inspect']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });

  it('encode extra operand prints usage to stderr and exits 1', () => {
    const r = run(['encode', 'a.png', 'b.png']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });

  it('inspect extra operand prints usage to stderr and exits 1', () => {
    const r = run(['inspect', 'a.uri', 'b.uri']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/^usage/i);
  });
});

describe('CLI encode success', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'data-uri-cli-encode-'));

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('encodes a PNG file', () => {
    const r = run(['encode', 'tests/fixtures/test.png']);
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==', 'base64');
    const expected = `${dataURI('image/png', bytes)}\n`;
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('encodes an SVG file', () => {
    const r = run(['encode', 'tests/fixtures/test.svg']);
    const expected = `${dataURI('image/svg+xml', readFileSync('tests/fixtures/test.svg'))}\n`;
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('encodes a file whose name contains spaces', () => {
    const src = 'tests/fixtures/test.png';
    const spaced = join(tmpDir, 'my file.png');
    copyFileSync(src, spaced);
    const r = run(['encode', spaced]);
    const bytes = readFileSync(spaced);
    const expected = `${dataURI('image/png', bytes)}\n`;
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('encodes a 1 MiB file with complete stdout', () => {
    const src = join(tmpDir, 'one-mib.png');
    const bytes = randomBytes(1_048_576);
    writeFileSync(src, bytes);
    const r = run(['encode', src]);
    const expected = `${dataURI('image/png', bytes)}\n`;
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });
});

describe('CLI encode failure', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'data-uri-cli-encode-fail-'));

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('fails for a missing file', () => {
    const r = run(['encode', join(tmpDir, 'does-not-exist.png')]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/ENOENT|no such/i);
  });

  it('fails for an unsupported extension', () => {
    const r = run(['encode', 'tests/fixtures/bytes.bin']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/unsupported file extension|\.bin/i);
  });

  it('fails for a file with no extension', () => {
    const noExt = join(tmpDir, 'noextension');
    writeFileSync(noExt, Buffer.from([0, 1, 2, 3]));
    const r = run(['encode', noExt]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/no extension|cannot determine/i);
  });

  it('fails for an empty file', () => {
    const empty = join(tmpDir, 'empty.png');
    writeFileSync(empty, '');
    const r = run(['encode', empty]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/empty|cannot encode/i);
  });

  it('fails when content exceeds 1 MiB', () => {
    const huge = join(tmpDir, 'huge.png');
    writeFileSync(huge, Buffer.alloc(1_048_577, 0));
    const r = run(['encode', huge]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/maximum|1,?048,?576|exceeds/i);
  });
});

describe('CLI inspect success', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'data-uri-cli-inspect-'));

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('inspects a valid URI file', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const uri = dataURI('image/png', bytes);
    const file = join(tmpDir, 'valid.uri');
    writeFileSync(file, uri);
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/png',
      category: 'image',
      byteLength: 4,
      sha256: sha256Hex(bytes),
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('strips a trailing LF before inspecting', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const uri = dataURI('image/png', bytes);
    const file = join(tmpDir, 'with-lf.uri');
    writeFileSync(file, `${uri}\n`);
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/png',
      category: 'image',
      byteLength: 4,
      sha256: sha256Hex(bytes),
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('strips a trailing CRLF before inspecting', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const uri = dataURI('image/png', bytes);
    const file = join(tmpDir, 'with-crlf.uri');
    writeFileSync(file, `${uri}\r\n`);
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/png',
      category: 'image',
      byteLength: 4,
      sha256: sha256Hex(bytes),
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('inspects a file whose name contains spaces', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const uri = dataURI('image/png', bytes);
    const file = join(tmpDir, 'my uri.txt');
    writeFileSync(file, uri);
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/png',
      category: 'image',
      byteLength: 4,
      sha256: sha256Hex(bytes),
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('inspects an SVG URI', () => {
    const bytes = Buffer.from('<svg></svg>');
    const uri = dataURI('image/svg+xml', bytes);
    const file = join(tmpDir, 'svg.uri');
    writeFileSync(file, uri);
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/svg+xml',
      category: 'image',
      byteLength: 11,
      sha256: sha256Hex(bytes),
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('inspects a file at exactly 1 MiB decoded bytes', () => {
    const bytes = randomBytes(1_048_576);
    const uri = dataURI('image/png', bytes);
    const file = join(tmpDir, 'one-mib.uri');
    writeFileSync(file, uri);
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/png',
      category: 'image',
      byteLength: 1_048_576,
      sha256: sha256Hex(bytes),
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });

  it('inspects the literal URI data:image/png;base64,AAECAw==', () => {
    const file = join(tmpDir, 'known-answer.uri');
    writeFileSync(file, 'data:image/png;base64,AAECAw==');
    const r = run(['inspect', file]);
    const expected = JSON.stringify({
      mediaType: 'image/png',
      category: 'image',
      byteLength: 4,
      sha256: '054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8',
    }) + '\n';
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(expected);
    expect(r.stderr).toBe('');
  });
});

describe('CLI inspect failure', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'data-uri-cli-inspect-fail-'));

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it('fails for a missing file', () => {
    const r = run(['inspect', join(tmpDir, 'missing.uri')]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/ENOENT|no such/i);
  });

  it('fails for invalid UTF-8', () => {
    const file = join(tmpDir, 'bad-utf8.uri');
    writeFileSync(file, Buffer.from([0xff, 0xfe, 0xfd]));
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/utf-8|utf8|invalid/i);
  });

  it('fails when the file does not start with data:', () => {
    const file = join(tmpDir, 'not-data-uri.uri');
    writeFileSync(file, 'http://example.com');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/data:/i);
  });

  it('fails when the file is missing ;base64,', () => {
    const file = join(tmpDir, 'no-base64.uri');
    writeFileSync(file, 'data:image/png,hello');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/;base64,/i);
  });

  it('fails for an unsupported MIME type', () => {
    const file = join(tmpDir, 'bad-mime.uri');
    writeFileSync(file, 'data:text/plain;base64,SGVsbG8=');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/unsupported|malformed/i);
  });

  it('fails for extra MIME parameters', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const uri = `data:image/png;charset=utf-8;base64,${bytes.toString('base64')}`;
    const file = join(tmpDir, 'extra-param.uri');
    writeFileSync(file, uri);
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/unsupported|malformed/i);
  });

  it('fails for whitespace in Base64 payload', () => {
    const file = join(tmpDir, 'whitespace.uri');
    writeFileSync(file, 'data:image/png;base64,AA EC Aw==');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/canonical|base64/i);
  });

  it('fails for URL-safe Base64 characters', () => {
    const file = join(tmpDir, 'urlsafe.uri');
    writeFileSync(file, 'data:image/png;base64,-_-_');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/canonical|base64/i);
  });

  it('fails for non-canonical padding bits', () => {
    const file = join(tmpDir, 'bad-pad.uri');
    writeFileSync(file, 'data:image/png;base64,YR==');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/padding|canonical/i);
  });

  it('fails for an empty payload', () => {
    const file = join(tmpDir, 'empty-payload.uri');
    writeFileSync(file, 'data:image/png;base64,');
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/empty/i);
  });

  it('fails when decoded bytes exceed 1 MiB', () => {
    const big = randomBytes(1_048_577);
    const file = join(tmpDir, 'too-big.uri');
    writeFileSync(file, dataURI('image/png', big));
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/maximum|1,?048,?576|exceeds/i);
  });

  it('fails when there is trailing content after the URI', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const file = join(tmpDir, 'trailing.uri');
    writeFileSync(file, `${dataURI('image/png', bytes)}\nextra stuff`);
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/data:|invalid|trailing/i);
  });

  it('fails when there is leading whitespace before the URI', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const file = join(tmpDir, 'leading.uri');
    writeFileSync(file, `\n${dataURI('image/png', bytes)}`);
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/data:|invalid|whitespace/i);
  });

  it('fails for a UTF-8 BOM at the start of the file', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const uri = dataURI('image/png', bytes);
    const file = join(tmpDir, 'bom.uri');
    writeFileSync(file, Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(uri)]));
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/data:|invalid|bom|utf-8/i);
  });

  it('fails when the URI is followed by \'\\n\\n\'', () => {
    const bytes = Buffer.from([0, 1, 2, 3]);
    const file = join(tmpDir, 'double-newline.uri');
    writeFileSync(file, `${dataURI('image/png', bytes)}\n\n`);
    const r = run(['inspect', file]);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/data:|invalid|trailing|newline/i);
  });
});

describe('CLI failure format', () => {
  it('does not leak a stack trace on library errors', () => {
    const r = run(['inspect', 'tests/fixtures/bytes.bin']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).not.toMatch(/\sat\s/);
    expect(r.stderr).not.toMatch(/src\\/);
  });

  it('writes nothing to stdout on failure', () => {
    const r = run(['encode', 'tests/fixtures/bytes.bin']);
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
  });
});
