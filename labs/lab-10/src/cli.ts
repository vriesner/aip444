#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DataURIError, encodeFile, parseDataURI, decodeToBuffer } from './index.js';

const USAGE = 'Usage: cli encode <media-file> | cli inspect <data-uri-file> | cli --help';

function usage(toStdout: boolean): void {
  const stream = toStdout ? process.stdout : process.stderr;
  stream.write(`${USAGE}\n`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    usage(false);
    process.exit(1);
  }

  if (args[0] === '--help') {
    if (args.length !== 1) {
      usage(false);
      process.exit(1);
    }
    usage(true);
    process.exitCode = 0;
    return;
  }

  if (args.length !== 2 || (args[0] !== 'encode' && args[0] !== 'inspect')) {
    usage(false);
    process.exit(1);
  }

  const [command, operand] = args;

  try {
    if (command === 'encode') {
      const data = await encodeFile(operand);
      process.stdout.write(`${data.raw}\n`);
      process.exitCode = 0;
      return;
    } else {
      const buffer = await readFile(operand);
      let text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer);

      if (text.endsWith('\r\n')) {
        text = text.slice(0, -2);
      } else if (text.endsWith('\n')) {
        text = text.slice(0, -1);
      }

      if (text.includes('\n') || text.includes('\r')) {
        throw new DataURIError(
          'Inspect file must contain exactly one URI, optionally followed by one final line ending; remove invalid whitespace or trailing content.',
        );
      }

      const parsed = parseDataURI(text);
      const bytes = decodeToBuffer(text);
      const result = {
        mediaType: parsed.mediaType,
        category: parsed.category,
        byteLength: parsed.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      };
      process.stdout.write(`${JSON.stringify(result)}\n`);
      process.exitCode = 0;
      return;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`${message}\n`);
    process.exit(1);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
