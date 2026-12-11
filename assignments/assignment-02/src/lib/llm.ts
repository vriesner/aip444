// src/lib/llm.ts

import dotenv from "dotenv";
import path from "node:path";
import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { debug, error } from "./log.js";
import { recordCost } from "./cost.js";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env"), quiet: true }); // repo-root .env
dotenv.config({ quiet: true }); // local .env fallback

const FALLBACK_MODEL = "openai/gpt-4o-mini";
export const MODELS = {
  extract: process.env.MODEL_EXTRACT ?? FALLBACK_MODEL,
  analyze: process.env.MODEL_ANALYZE ?? FALLBACK_MODEL,
  profile:
    process.env.MODEL_PROFILE ?? process.env.MODEL_ANALYZE ?? FALLBACK_MODEL,
};

let client: OpenAI | null = null;
/** Created lazily so commands that don't call the LLM don't need a key. */
export function getClient(): OpenAI {
  if (client) return client;
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    error(
      "Missing OPENROUTER_API_KEY. Add it to your .env file (see .env.example).",
    );
    process.exit(1);
  }
  client = new OpenAI({ baseURL: "https://openrouter.ai/api/v1", apiKey });
  return client;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry only transient failures (429, 5xx, network). Exponential backoff, bounded. */
export async function createWithRetry(
  params: Record<string, unknown>,
  maxRetries: number,
  label: string,
): Promise<OpenAI.Chat.ChatCompletion> {
  for (let attempt = 0; ; attempt++) {
    try {
      return (await getClient().chat.completions.create(
        params as any,
      )) as OpenAI.Chat.ChatCompletion;
    } catch (e) {
      const status = (e as { status?: number }).status;
      const retryable = status === undefined || status === 429 || status >= 500;
      if (!retryable || attempt >= maxRetries) {
        throw new Error(
          `[${label}] API call failed${status ? ` (HTTP ${status})` : ""}: ${(e as Error).message}`,
        );
      }
      const delay = 1000 * 2 ** attempt;
      debug("llm", `API error on ${label}, retrying`, {
        status,
        attempt: attempt + 1,
        delayMs: delay,
      });
      await sleep(delay);
    }
  }
}

export interface StructuredCallOptions<S extends z.ZodTypeAny> {
  schema: S;
  schemaName: string; // letters/numbers/underscores only, e.g. "job_posting"
  system: string;
  user: string;
  scope: string; // cost bucket, e.g. "phase1"
  label: string; // for logs/errors, e.g. "extract:acme.pdf"
  model?: string;
  temperature?: number;
  maxApiRetries?: number; // default 2
  maxValidationRetries?: number; // default 1
}

/** One schema-constrained LLM call. Validates with Zod; on a validation failure,
 *  feeds the error back to the model and retries (bounded). */
export async function structuredCall<S extends z.ZodTypeAny>(
  opts: StructuredCallOptions<S>,
): Promise<z.infer<S>> {
  const model = opts.model ?? MODELS.extract;
  const maxValidationRetries = opts.maxValidationRetries ?? 1;

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: opts.system },
    { role: "user", content: opts.user },
  ];

  let problem = "";
  for (let attempt = 0; attempt <= maxValidationRetries; attempt++) {
    const params = {
      model,
      messages,
      temperature: opts.temperature ?? 0,
      response_format: zodResponseFormat(opts.schema, opts.schemaName), // strict json_schema
      provider: { require_parameters: true }, // OpenRouter: only route to providers that honour the schema
      usage: { include: true }, // OpenRouter: return cost in the response
    };
    const res = await createWithRetry(
      params,
      opts.maxApiRetries ?? 2,
      opts.label,
    );

    const usage = res.usage as
      | (OpenAI.CompletionUsage & { cost?: number })
      | undefined;
    await recordCost({
      scope: opts.scope,
      label: opts.label,
      model,
      promptTokens: usage?.prompt_tokens ?? 0,
      completionTokens: usage?.completion_tokens ?? 0,
      costUsd: usage?.cost ?? null,
      estimated: usage?.cost === undefined,
    });

    const choice = res.choices[0];
    const content = choice?.message?.content;
    problem = "";

    if (choice?.finish_reason === "length") {
      problem = "output was truncated (hit the token limit)";
    } else if (!content) {
      problem = "model returned an empty response";
    } else {
      let json: unknown;
      try {
        json = JSON.parse(content);
      } catch (e) {
        problem = `response was not valid JSON: ${(e as Error).message}`;
      }
      if (!problem) {
        const parsed = opts.schema.safeParse(json);
        if (parsed.success) {
          debug("llm", `ok ${opts.label}`, {
            model,
            attempt: attempt + 1,
            promptTokens: usage?.prompt_tokens,
            completionTokens: usage?.completion_tokens,
            costUsd: usage?.cost ?? "n/a",
          });
          return parsed.data;
        }
        problem = parsed.error.issues
          .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
          .join("; ");
      }
    }

    debug("llm", `validation failure on ${opts.label}`, {
      attempt: attempt + 1,
      problem,
    });
    if (content) {
      messages.push(
        { role: "assistant", content },
        {
          role: "user",
          content: `That output failed validation: ${problem}. Return a corrected response that matches the schema exactly.`,
        },
      );
    }
  }

  throw new Error(
    `[${opts.label}] structured output still invalid after ${maxValidationRetries + 1} attempts: ${problem}`,
  );
}
