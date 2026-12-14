- Accept only data:<supported-mime-type>;base64,<payload>, with the exact lowercase spelling shown above. Reject additional parameters, omitted MIME types, and non-Base64 Data URIs.
- Require canonical standard Base64. Reject whitespace, URL-safe - and _, misplaced or excess padding, missing required padding, and noncanonical padding bits. Decoding and re-encoding the payload must produce exactly the original payload. Validate the alphabet and structure too: some decoders silently discard invalid characters.
- Reject empty content. A valid decoded payload contains at least one byte.
- Set the maximum decoded media size to 1,048,576 bytes (1 MiB), inclusive. This applies to file encoding, buffer/bytes encoding, parsing, and decoding. It is a limit on media bytes, not URI characters.
- Include the decoded byte count in every returned DataURI object as byteLength (TS) or byte_length (Python).
- Determine an input file's MIME type from its final extension, case-insensitively. .jpg and .jpeg both map to image/jpeg. A filename without a supported extension is an error.
- Preserve bytes exactly. This library does not identify media formats from their contents, check that an image is viewable, or sanitize SVG. A JPEG named photo.png will be labeled image/png; document this limitation rather than pretending to detect it.
- Decoding to a file must never overwrite an existing file. Use exclusive file creation, not a separate “does it exist?” check followed by a normal write. Validate the URI before creating the destination.
- Use the supplied DataURIError for invalid URI syntax, unsupported media types/extensions, invalid Base64, empty content, and size-limit failures. Preserve ordinary filesystem errors for missing files, existing destinations, permission failures, and other I/O problems. Exact error wording is not part of the contract, but messages should explain the problem.

## CLI

Commands: `encode <media-file>` and `inspect <data-uri-file>`.

- `encode` prints only the complete Data URI plus one final newline to stdout.
- `inspect` reads a UTF-8 text file containing a Data URI and prints exactly one
  JSON object plus one final newline to stdout, with exactly these keys:
  `mediaType`, `category`, `byteLength`, `sha256`.
- `sha256` is 64 lowercase hex characters computed from the decoded media bytes,
  not the URI text or Base64 payload.
- The inspect file must contain exactly a URI, optionally followed by one final
  `\n` or `\r\n`. Remove only that one line ending; do not use a general trim.
- Inspect input is decoded as strict UTF-8; invalid UTF-8 is rejected.
- The 1 MiB limit applies to decoded media bytes, not the text file's length.
- The CLI uses the library's public API (`./index.js`) and does not duplicate
  encoding or parsing logic.
- Success: exit 0, stderr empty.
- Failure (invalid arguments, invalid input, I/O errors): exit 1, stdout empty,
  a helpful message on stderr, no stack traces.
- A standalone `--help` prints usage to stdout and exits 0.
- No arguments, unknown command, missing operand, or extra operand: usage to
  stderr, exit 1, stdout empty.
- Filenames containing spaces must work; no shell is invoked.