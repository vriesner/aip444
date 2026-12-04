import dotenv from "dotenv";
import path from "node:path";
import OpenAI from "openai";
import { tavily } from "@tavily/core";
import {
  tool,
  setDefaultOpenAIClient,
  setOpenAIAPI,
  setTracingDisabled,
} from "@openai/agents";
import { z } from "zod";

console.log("AIP444 Fall 2026 - Lab 09");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const MODEL = "deepseek/deepseek-v4.1-flash-1017";
const READ_URL_MAX_CHARS = 10_000;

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
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: requireEnv("OPENROUTER_API_KEY"),
});
const tvly = tavily({ apiKey: requireEnv("TAVILY_API_KEY") });

// Point the Agents SDK at OpenRouter (Chat Completions, no OpenAI tracing)
setDefaultOpenAIClient(openai);
setOpenAIAPI("chat_completions");
setTracingDisabled(true);

// ---------------------------------------------------------------------------
// Step 1: read_url (Jina Reader)
// ---------------------------------------------------------------------------
export async function readUrl(url: string): Promise<string> {
  try {
    const response = await fetch(`https://r.jina.ai/${url}`, {
      headers: { Accept: "text/markdown" },
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      return (
        `ERROR: Could not read ${url} (HTTP ${response.status} ${response.statusText}). ` +
        `The page may be blocked, paywalled, or missing. Try a different URL ` +
        `(e.g. the site's About page) or search for the content instead.`
      );
    }

    const text = await response.text();
    if (!text.trim()) {
      return `ERROR: ${url} returned no readable content.`;
    }

    if (text.length > READ_URL_MAX_CHARS) {
      return (
        text.slice(0, READ_URL_MAX_CHARS) +
        `\n\n[TRUNCATED: showing first ${READ_URL_MAX_CHARS} of ${text.length} characters]`
      );
    }
    return text;
  } catch (err) {
    return `ERROR: Failed to fetch ${url}: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export const readUrlTool = tool({
  name: "read_url",
  description:
    "Fetch a web page and return its content as Markdown (truncated to the first ~10,000 characters). " +
    "Use it to read the source being evaluated, About/author/editorial-policy pages, and corroborating articles.",
  parameters: z.object({
    url: z.string().describe("The full URL (including https://) to read"),
  }),
  execute: async ({ url }) => {
    log(`[tool] read_url -> ${url}`);
    return readUrl(url);
  },
});

// ---------------------------------------------------------------------------
// Step 2: web_search (Tavily)
// ---------------------------------------------------------------------------
export async function webSearch(query: string): Promise<string> {
  try {
    const res = await tvly.search(query, { maxResults: 5 });
    if (!res.results?.length) {
      return `No results found for "${query}". Try rephrasing the query.`;
    }
    return JSON.stringify(
      res.results.map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.content,
      })),
      null,
      2,
    );
  } catch (err) {
    return (
      `ERROR: Search failed for "${query}": ${err instanceof Error ? err.message : String(err)}. ` +
      `If this is a rate limit, wait briefly or try a different query.`
    );
  }
}

export const webSearchTool = tool({
  name: "web_search",
  description:
    "Search the web. Use it to research authors, publications, corroborate claims, find fact-checks, and locate primary sources.",
  parameters: z.object({
    query: z.string().describe("The search query"),
  }),
  execute: async ({ query }) => {
    log(`[tool] web_search -> ${query}`);
    return webSearch(query);
  },
});

// ---------------------------------------------------------------------------
// TEMP smoke test (we'll remove this when we build the agent)
// ---------------------------------------------------------------------------
const readResult = await readUrl("https://www.statcan.gc.ca/en/about/about-us");
console.log("\n--- read_url test (first 500 chars) ---");
console.log(readResult.slice(0, 500));

const searchResult = await webSearch("Statistics Canada editorial standards");
console.log("\n--- web_search test ---");
console.log(searchResult);