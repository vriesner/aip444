# Lab 10 — Data URI Library & CLI

TypeScript library and command-line tool for encoding media files/bytes into Data URIs and decoding them back.

## Install and verify

```bash
npm install
npm run typecheck   # tsc --noEmit over src/ and tests/
npm test            # prints the lab header, then runs the full Vitest suite
```

Watch mode while iterating:

```bash
npm run test:watch
```

## CLI usage

The CLI entry point is `src/cli.ts`. Run it via `tsx` (the test suite and examples below use `node --import tsx`):

```bash
node --import tsx src/cli.ts encode <media-file>
node --import tsx src/cli.ts inspect <data-uri-file>
node --import tsx src/cli.ts --help
```

The CLI prints nothing extra — success writes only the requested output plus one trailing newline to stdout, and failure writes a short message to stderr.

### `encode` example

```bash
node --import tsx src/cli.ts encode tests/fixtures/test.png
```

Stdout:

```text
data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==
```

### `inspect` example

```bash
echo 'data:image/png;base64,AAECAw==' > sample.uri
node --import tsx src/cli.ts inspect sample.uri
```

Stdout is exactly one JSON object with these keys (plus a trailing newline):

```json
{"mediaType":"image/png","category":"image","byteLength":4,"sha256":"054edec1d0211f624fed0cbca9d4f9400b0e491c43742af2c5b0abebf0c990d8"}
```

- `mediaType` — the supported MIME type from the URI.
- `category` — `"image"`, `"audio"`, or `"video"`.
- `byteLength` — the decoded media size in bytes.
- `sha256` — 64 lowercase hex characters from the decoded bytes, not from the URI text or Base64 payload.

## Library API

The public API is exported from `src/index.ts`:

- `encodeFile(filePath)` — read a file and return a `DataURI`.
- `encodeBuffer(data, mimeType)` — encode a `Buffer` or `Uint8Array`.
- `parseDataURI(uri)` — parse and validate a URI, returning a `DataURI` object.
- `decodeToBuffer(uri)` — return the decoded bytes as a `Buffer`.
- `decodeToFile(uri, outputPath)` — write decoded bytes to a new file without overwriting.
- `DataURIError`, `MAX_MEDIA_BYTES`, schemas, and `EXTENSION_TO_MIME` map.

## Supported URI form

The library accepts only this exact shape:

```text
data:<supported-mime-type>;base64,<payload>
```

Requirements:

- The prefix must be the literal lowercase `data:`.
- The MIME type must be one of the supported types listed below, with no extra parameters such as `;charset=utf-8`.
- The marker must be the literal lowercase `;base64,`.
- Non-Base64 Data URIs are rejected.

## Supported MIME types and file extensions

MIME type is determined from the final file extension only, case-insensitively.

| Extension(s) | MIME type     | Category |
|--------------|---------------|----------|
| `png`        | `image/png`   | image    |
| `jpg`, `jpeg`| `image/jpeg`  | image    |
| `gif`        | `image/gif`   | image    |
| `webp`       | `image/webp`  | image    |
| `svg`        | `image/svg+xml`| image   |
| `mp3`        | `audio/mpeg`  | audio    |
| `wav`        | `audio/wav`   | audio    |
| `ogg`        | `audio/ogg`   | audio    |
| `mp4`        | `video/mp4`   | video    |
| `webm`       | `video/webm`  | video    |

## Canonical Base64 rules

The parser enforces canonical standard Base64:

- Alphabet: `A–Z`, `a–z`, `0–9`, `+`, `/` only.
- URL-safe characters `-` and `_` are rejected.
- Whitespace anywhere in the payload is rejected.
- Length must be a multiple of four.
- Padding must be exactly `=`, `==`, or absent when not required, and must appear only at the end.
- Missing required padding, excess padding, and misplaced padding are all rejected.
- Non-canonical padding bits are rejected: re-encoding the decoded bytes must reproduce the original payload exactly.

## Size limit

The maximum decoded media size is **1,048,576 bytes (1 MiB)**, inclusive. This limit applies to file encoding, buffer encoding, parsing, and decoding. It is a limit on decoded bytes, not on URI character count.

## Important limitations

- **MIME type comes from the file extension, not the contents.** A JPEG saved as `photo.png` will be labeled `image/png`. The bytes are preserved exactly; the library does not identify media formats from their contents.
- **SVG is not sanitized.** SVG markup is encoded and decoded byte-for-byte; no validation or cleaning is performed.
- **No content validation.** The library does not check whether an image is viewable or whether a file matches its extension.

## `decodeToFile` no-overwrite behavior

`decodeToFile(uri, outputPath)` never overwrites an existing destination:

- The URI is validated **before** any filesystem write.
- The output file is created with the exclusive flag (`wx`), so the OS atomically fails with `EEXIST` if the path already exists.
- The existing file is left unchanged.
- Ordinary filesystem errors such as `ENOENT` (missing parent directory) and `EEXIST` are preserved as-is, not wrapped in `DataURIError`.

## Error handling

`DataURIError` is thrown for:

- Invalid URI syntax or unsupported URI forms
- Unsupported media types or file extensions
- Invalid or non-canonical Base64
- Empty content
- Content exceeding the 1 MiB limit

Ordinary filesystem errors (`ENOENT`, `EEXIST`, `EACCES`, etc.) are preserved unchanged.

## Platform notes

- The dangling-symlink test in `tests/decode.test.ts` is skipped on Windows (`process.platform === 'win32'`) because Windows symlink semantics differ from POSIX.

## Models used

| Purpose | Model ID |
|---------|----------|
| Initial implementation of `index`, types, `encode`, and `decode` | `deepseek/deepseek-v4.1-flash-1017` |
| Gap review | `openai/gpt-6-luna` |
| Final review | `openai/gpt-6.1-terra` |