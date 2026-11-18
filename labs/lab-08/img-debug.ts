import 'dotenv/config';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import OpenAI from 'openai';
import { tavily } from '@tavily/core';
import { z } from 'zod';
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/chat/completions';

console.log("AIP444 Fall 2026 - Lab 08");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const MODEL = process.env.MODEL ?? 'anthropic/claude-haiku-5.5';
const MAX_IMAGE_SIDE = 1024;
const JPEG_QUALITY = 85;
const MAX_ITERATIONS = 5;

const log = (...args: unknown[]) => console.error(...args); // stderr = debug logging

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    log(`Missing ${name}. Add it to your .env file.`);
    process.exit(1);
  }
  return v;
}

const openai = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: requireEnv('OPENROUTER_API_KEY'),
});
const tvly = tavily({ apiKey: requireEnv('TAVILY_API_KEY') });

// ---------------------------------------------------------------------------
// Step 1: Image optimization pipeline
// ---------------------------------------------------------------------------
async function processImage(path: string): Promise<string> {
  const original = await fs.readFile(path);

  const jpeg = await sharp(original)
    .rotate() // auto-orient from EXIF
    .resize(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' }) // transparency -> white
    .jpeg({ quality: JPEG_QUALITY })
    .toBuffer();

  const base64 = jpeg.toString('base64');
  const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`;
  log(
    `📐 Image: original ${kb(original.length)} -> JPEG ${kb(jpeg.length)} -> base64 ${kb(base64.length)}`
  );
  return base64;
}

// ---------------------------------------------------------------------------
// Step 2: The lookup_error tool (schema for the model + Zod for validation)
// ---------------------------------------------------------------------------
const tools: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'lookup_error',
      description:
        'Searches the web for technical documentation, coding errors, and other details to help with debugging the error.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'The search query to use based on the screenshot',
          },
        },
        required: ['query'],
      },
    },
  },
];

const LookupErrorArgs = z.object({ query: z.string().min(1) });

async function lookupError(rawArgs: string): Promise<string> {
  let args: z.infer<typeof LookupErrorArgs>;
  try {
    args = LookupErrorArgs.parse(JSON.parse(rawArgs));
  } catch (err) {
    return `Error: invalid arguments for lookup_error: ${String(err)}`;
  }

  log(`🔎 Searching Tavily for "${args.query}"...`);
  try {
    const res = await tvly.search(args.query, {
      maxResults: 5,
      searchDepth: 'basic',
      includeAnswer: false,
      // For very recent frameworks, you can restrict to newer pages:
      // startDate: '2025-01-01',
    });

    if (!res.results.length) return 'No results found.';
    return res.results
      .map((r, i) => `[${i + 1}] ${r.title}\nURL: ${r.url}\n${r.content}`)
      .join('\n\n');
  } catch (err) {
    return `Error: search failed: ${String(err)}`;
  }
}