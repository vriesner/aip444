// src/lib/tavily.ts
// Minimal Tavily Search API client: https://docs.tavily.com/documentation/api-reference/endpoint/search

import { debug } from "./log.js";

export interface SearchResult {
  title: string;
  url: string;
  content: string; // snippet, truncated to keep agent context small
}

/** Search can't work at all (e.g. no key). Research should be marked unavailable. */
export class SearchUnavailableError extends Error {}

const SNIPPET_CHARS = 700;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function tavilySearch(
  query: string,
  maxResults = 5,
  maxRetries = 2,
): Promise<SearchResult[]> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) {
    throw new SearchUnavailableError("TAVILY_API_KEY is not set");
  }

  for (let attempt = 0; ; attempt++) {
    let status: number | undefined;
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          query,
          search_depth: "basic",
          max_results: maxResults,
          include_answer: false,
          include_raw_content: false,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      status = res.status;

      if (res.status === 401 || res.status === 403) {
        throw new SearchUnavailableError(`Tavily rejected the API key (HTTP ${res.status})`);
      }
      if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);

      const body = (await res.json()) as {
        results?: Array<{ title?: string; url?: string; content?: string }>;
      };

      return (body.results ?? [])
        .filter((r) => typeof r.url === "string" && r.url.startsWith("http"))
        .map((r) => ({
          title: (r.title ?? "").trim() || r.url!,
          url: r.url!,
          content: (r.content ?? "").replace(/\s+/g, " ").trim().slice(0, SNIPPET_CHARS),
        }));
    } catch (e) {
      if (e instanceof SearchUnavailableError) throw e;
      const retryable = status === undefined || status === 429 || status >= 500;
      if (!retryable || attempt >= maxRetries) {
        throw new Error(`Search failed for "${query}": ${(e as Error).message}`);
      }
      const delay = 1000 * 2 ** attempt;
      debug("research", "search error, retrying", { status, attempt: attempt + 1, delayMs: delay });
      await sleep(delay);
    }
  }
}
