// src/lib/pdf.ts

import fs from "node:fs/promises";
import { extractText, getDocumentProxy } from "unpdf";
import { debug } from "./log.js";

export class PdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfError";
  }
}

const MIN_CHARS = 200;      // less than this almost certainly means a scanned/image-only PDF
const MAX_CHARS = 40_000;   // safety cap so one huge PDF can't blow up the context

export async function readFileBytes(file: string): Promise<Buffer> {
  try {
    return await fs.readFile(file);
  } catch (e) {
    throw new PdfError(`Cannot read file ${file}: ${(e as Error).message}`);
  }
}

/** Extract cleaned text from PDF bytes. `label` is only used in error messages. */
export async function extractPdfText(bytes: Uint8Array, label: string): Promise<string> {
  let text: string;
  let pages = 0;
  try {
    const pdf = await getDocumentProxy(new Uint8Array(bytes)); // copy: pdf.js may detach the buffer
    const result = await extractText(pdf, { mergePages: true });
    text = result.text;
    pages = result.totalPages;
  } catch (e) {
    throw new PdfError(`Could not parse PDF "${label}" (corrupt or encrypted?): ${(e as Error).message}`);
  }

  text = text
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (text.length < MIN_CHARS) {
    throw new PdfError(
      `PDF "${label}" has almost no extractable text (${text.length} chars). ` +
        `It may be a scanned image. Re-save it with "Print to PDF" from the browser.`,
    );
  }

  if (text.length > MAX_CHARS) {
    debug("extract", `truncating ${label}`, { from: text.length, to: MAX_CHARS });
    text = text.slice(0, MAX_CHARS);
  }

  debug("extract", `extracted text from ${label}`, { pages, chars: text.length });
  return text;
}