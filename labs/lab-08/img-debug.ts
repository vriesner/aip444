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
