import OpenAI from 'openai';
import { zodResponseFormat } from 'openai/helpers/zod';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

import { flashcardsResponseSchema } from './schemas.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load the shared .env file.
dotenv.config({
  path: resolve(__dirname, '../../.env'),
});

const MODEL_ONE = 'deepseek/deepseek-v4.1-flash';

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  throw new Error('OPENROUTER_API_KEY not found in .env');
}

// Configure the OpenAI SDK to use OpenRouter.
const openai = new OpenAI({
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: OPENROUTER_API_KEY,
});

/**
 * Generates flashcards from the provided notes using Structured Outputs.
 * @param notes - The raw text of the course notes.
 * @param cards - The number of cards to generate.
 * @returns The structured flashcard response.
 */
export async function generateFlashcards(notes: string, cards: number) {
  // Read the system prompt from the lab directory.
  const systemPrompt = readFileSync(
    resolve(__dirname, 'SYSTEM_PROMPT.md'),
    'utf-8',
  );

  // Ask the model to generate the requested number of flashcards.
  const completion = await openai.chat.completions.parse({
    model: MODEL_ONE,
    messages: [
      {
        role: 'system',
        content: systemPrompt,
      },
      {
        role: 'user',
        content: `Generate exactly ${cards} flashcards from these course notes.

COURSE NOTES:
${notes}`,
      },
    ],
    response_format: zodResponseFormat(
      flashcardsResponseSchema,
      'flashcards',
    ),
  });

  const parsed = completion.choices[0]?.message.parsed;

  if (!parsed) {
    const message = completion.choices[0]?.message;
    throw new Error(
      `The model did not return parsed flashcards. Finish reason: ${
        completion.choices[0]?.finish_reason ?? 'unknown'
      }. Message: ${JSON.stringify(message)}`,
    );
  }

  return parsed;
}