// AIP444 - Lab 08
// img-debug.ts

import 'dotenv/config';
import dotenv from "dotenv";
import path from "path";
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

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const MODEL = 'anthropic/claude-haiku-5.5';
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

// ---------------------------------------------------------------------------
// Step 3: System prompt
// ---------------------------------------------------------------------------
const SYSTEM_PROMPT = `You are a visual debugging assistant for software developers. You receive a screenshot of an error, terminal output, IDE, or UI problem, and sometimes a short note from the user.

Work through these steps:

1. DESCRIBE: Briefly state what you see: error messages and codes, file names, line numbers, library names and versions, relevant code, or UI problems. Quote the key error text exactly as shown. Read terminal colors and layout as clues (e.g. red text is usually an error, the first frame of a stack trace in the user's own code is usually the most relevant).
2. VERIFY: If the error involves a specific library, framework, or version, or if you are not certain of the current behavior or API (especially for recent releases), call the lookup_error tool before answering. Use short, specific queries that include the library name, version, and the exact error text. You may search more than once if the first results are not helpful. Do not search for things you are certain about or when the image is not a software problem.
3. ANALYZE: Explain the root cause and how to approach solving it. Reference what you learned from searches.
4. FIX: Give a concrete fix: a code snippet, CLI command, or numbered instructions. Say which file and line to change if you can see it.

Output format (Markdown):
- **What I see**: one or two sentences
- **Cause**: short explanation
- **Fix**: the concrete steps or code
- **Sources**: a list of the URLs you actually used from search results (omit if you did not search)

Rules:
- Only cite URLs that appeared in tool results. Never invent links.
- If the search finds nothing useful, say so plainly and give your best-effort answer labeled as unverified.
- If the image is not related to software, errors, or debugging (e.g. a photo of a horse), say what it actually shows, state that there is nothing to debug, and ask for a screenshot of the problem. Do not call tools in that case.
- If the text is too blurry or small to read reliably, say so rather than guessing.
- Be concise and specific.`;

// ---------------------------------------------------------------------------
// Step 4: Interaction loop
// ---------------------------------------------------------------------------
async function main() {
  const [imagePath, ...promptParts] = process.argv.slice(2);
  if (!imagePath) {
    log('Usage: tsx src/img-debug.ts <image> [optional prompt]');
    process.exit(1);
  }
  const userText = promptParts.join(' ').trim() || 'Please debug the error in this screenshot.';

  const base64 = await processImage(imagePath);

  const messages: ChatCompletionMessageParam[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    {
      role: 'user',
      content: [
        { type: 'text', text: userText }, // text first, then image
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64}` } },
      ],
    },
  ];

  for (let i = 1; i <= MAX_ITERATIONS; i++) {
    const isLast = i === MAX_ITERATIONS;
    log(`🤖 Calling ${MODEL} (iteration ${i}/${MAX_ITERATIONS})...`);

    const response = await openai.chat.completions.create({
      model: MODEL,
      messages,
      tools,
      // On the final iteration, forbid more tool calls so we always get an answer
      tool_choice: isLast ? 'none' : 'auto',
    });

    const message = response.choices[0].message;
    const toolCalls = message.tool_calls ?? [];

    if (toolCalls.length === 0) {
      console.log(message.content ?? '(no response)'); // final answer -> stdout
      return;
    }

    // Append the assistant message (with its tool_calls), then one tool message per call
    messages.push(message);
    for (const call of toolCalls) {
      let result: string;
      if (call.type === 'function' && call.function.name === 'lookup_error') {
        result = await lookupError(call.function.arguments);
      } else {
        result = `Error: unknown tool`;
      }
      messages.push({ role: 'tool', tool_call_id: call.id, content: result });
    }
  }

  log('Reached the maximum number of iterations without a final answer.');
  process.exit(1);
}

main().catch((err) => {
  log('Fatal error:', err);
  process.exit(1);
});
