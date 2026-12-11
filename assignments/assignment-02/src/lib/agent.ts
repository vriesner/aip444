// src/lib/agent.ts
// One tool-calling model turn, shared by the research and interviewer agents.
// Reuses the OpenRouter client, retry logic, and cost tracking from llm.ts.

import type OpenAI from "openai";
import { recordCost } from "./cost.js";
import { createWithRetry, MODELS } from "./llm.js";
import { debug } from "./log.js";

export const AGENT_MODELS = {
  research: process.env.MODEL_RESEARCH ?? MODELS.analyze,
  interview: process.env.MODEL_INTERVIEW ?? MODELS.analyze,
  grade: process.env.MODEL_GRADE ?? MODELS.analyze,
};

export type Msg = OpenAI.Chat.ChatCompletionMessageParam;
export type Tool = OpenAI.Chat.ChatCompletionTool;

export interface ToolCallRequest {
  id: string;
  name: string;
  rawArgs: string;
  args: Record<string, unknown>;
  argsError: string | null; // set when the model sent unparseable arguments
}

export interface AgentStep {
  text: string | null;
  calls: ToolCallRequest[];
  /** Ready to push onto the message history. */
  assistantMessage: Msg;
}

/** Helper for defining a function tool with a JSON-schema parameter object. */
export function defineTool(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[],
): Tool {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: {
        type: "object",
        properties,
        required,
        additionalProperties: false,
      },
    },
  };
}

/** Models whose providers rejected the strict tool options (remembered per run). */
const relaxedModels = new Set<string>();

function relax(params: Record<string, unknown>): Record<string, unknown> {
  const { parallel_tool_calls: _p, ...rest } = params;
  return { ...rest, tool_choice: "auto" };
}

export async function agentStep(opts: {
  model: string;
  messages: Msg[];
  tools: Tool[];
  scope: string; // cost bucket, e.g. "interview:<session-id>"
  label: string;
  temperature?: number;
}): Promise<AgentStep> {
  const params = {
    model: opts.model,
    messages: opts.messages,
    tools: opts.tools,
    tool_choice: "required", // the agent acts only through tools
    parallel_tool_calls: false,
    temperature: opts.temperature ?? 0.3,
    provider: { require_parameters: true }, // only providers that support tools
    usage: { include: true },
  };

  let res: OpenAI.Chat.ChatCompletion;
  if (relaxedModels.has(opts.model)) {
    res = await createWithRetry(relax(params), 2, opts.label);
  } else {
    try {
      res = await createWithRetry(params, 2, opts.label);
    } catch (e) {
      const msg = (e as Error).message;
      if (!/HTTP 404/.test(msg) || !/no endpoints/i.test(msg)) throw e;
      // No provider for this model supports tool_choice="required" or
      // parallel_tool_calls. Code already rejects turns without a tool call
      // and processes only the first call, so the relaxed form is safe.
      relaxedModels.add(opts.model);
      debug("llm", "provider lacks tool_choice=required/parallel_tool_calls; using tool_choice=auto", {
        model: opts.model,
      });
      res = await createWithRetry(relax(params), 2, opts.label);
    }
  }

  const usage = res.usage as
    | (OpenAI.CompletionUsage & { cost?: number })
    | undefined;
  await recordCost({
    scope: opts.scope,
    label: opts.label,
    model: opts.model,
    promptTokens: usage?.prompt_tokens ?? 0,
    completionTokens: usage?.completion_tokens ?? 0,
    costUsd: usage?.cost ?? null,
    estimated: usage?.cost === undefined,
  });

  const message = res.choices[0]?.message;
  const calls: ToolCallRequest[] = [];

  for (const tc of message?.tool_calls ?? []) {
    if (tc.type !== "function") continue;
    const rawArgs = tc.function.arguments || "{}";
    let args: Record<string, unknown> = {};
    let argsError: string | null = null;
    try {
      const parsed: unknown = JSON.parse(rawArgs);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      } else {
        argsError = "arguments must be a JSON object";
      }
    } catch (e) {
      argsError = `arguments were not valid JSON: ${(e as Error).message}`;
    }
    calls.push({ id: tc.id, name: tc.function.name, rawArgs, args, argsError });
  }

  debug("llm", `agent step ${opts.label}`, {
    model: opts.model,
    toolCalls: calls.map((c) => c.name),
    promptTokens: usage?.prompt_tokens,
    completionTokens: usage?.completion_tokens,
    costUsd: usage?.cost ?? "n/a",
  });

  const assistantMessage: Msg =
    calls.length > 0
      ? {
          role: "assistant",
          content: message?.content ?? null,
          tool_calls: calls.map((c) => ({
            id: c.id,
            type: "function" as const,
            function: { name: c.name, arguments: c.rawArgs },
          })),
        }
      : { role: "assistant", content: message?.content ?? "" };

  return { text: message?.content ?? null, calls, assistantMessage };
}

/** Read a string argument, trimmed; "" when missing or not a string. */
export function strArg(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  return typeof v === "string" ? v.trim() : "";
}
