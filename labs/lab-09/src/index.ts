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

// ---------------------------------------------------------------------------
// Step 3: assess_credibility (the "think" tool)
// ---------------------------------------------------------------------------
export const CredibilityAssessmentSchema = z.object({
  source_url: z.string().describe("The URL being evaluated"),
  source_type: z
    .enum([
      "peer_reviewed_journal",
      "news_organization",
      "government_agency",
      "nonprofit_organization",
      "corporate_blog",
      "personal_blog",
      "social_media",
      "wiki",
      "unknown",
    ])
    .describe("The category that best describes this source"),

  author: z.object({
    name: z
      .string()
      .describe(
        'Author name. If unknown after investigating, write "Unknown" and explain what you checked',
      ),
    credentials: z
      .string()
      .describe(
        "The author's qualifications and affiliations. If you could not find them, describe what you searched for",
      ),
    credibility_assessment: z
      .string()
      .describe(
        "Your assessment of the author's credibility on this topic. If unknown, explain how that affects the overall assessment",
      ),
  }),

  publication: z.object({
    name: z
      .string()
      .describe("Publication or website name. If not a recognized outlet, use the domain name"),
    reputation: z
      .string()
      .describe(
        "What your research revealed about this publication. If unknown, describe what you searched for",
      ),
    editorial_process: z
      .enum(["peer_reviewed", "editor_reviewed", "self_published", "unknown"])
      .describe("Evidence-based editorial process. Use 'unknown' if you found no evidence"),
  }),

  content_analysis: z.object({
    claims_supported_by_evidence: z
      .boolean()
      .describe("True only if the main claims are backed by data, citations, or primary sources you saw"),
    sources_cited: z.boolean().describe("Does the content cite its sources?"),
    corroborated_by_other_sources: z
      .boolean()
      .describe("True only if you found other credible sources reporting the same claims"),
    contradicted_by_other_sources: z
      .boolean()
      .describe(
        "True only if you found credible sources that CONTRADICT the claims. Finding no evidence either way is NOT a contradiction",
      ),
    primary_vs_secondary: z
      .enum(["primary_source", "secondary_source", "tertiary_source"])
      .describe("Is this original data/research, reporting on it, or a summary of reports?"),
    funding_or_sponsorship: z
      .string()
      .describe("Who funds the publication or research? If you found nothing, say what you checked"),
    date_published: z
      .string()
      .describe("Publication date, and whether the information is still current. Use 'Unknown' if not found"),
    bias_assessment: z
      .string()
      .describe(
        "Is the tone neutral or persuasive? Are counterarguments acknowledged? Cite specific language",
      ),
    claims_verified: z
      .array(z.string())
      .describe("Specific claims you verified with other sources"),
    claims_unverified: z
      .array(z.string())
      .describe("Specific claims you could NOT verify, and whether you found contradicting evidence or simply none"),
  }),

  transparency_score: z
    .number()
    .int()
    .min(1)
    .max(5)
    .describe("1-5 rating of how transparent the source is about authorship, methods, and funding"),

  overall_credibility: z
    .enum(["high", "medium", "low", "very_low"])
    .describe("Your overall credibility rating"),

  reasoning: z
    .string()
    .describe("Explain the rating, citing specific evidence from your research. Do not guess"),

  limitations: z
    .string()
    .describe("What you could not determine (blocked pages, failed searches, missing info)"),
});

export type CredibilityAssessment = z.infer<typeof CredibilityAssessmentSchema>;

// The "think" tool: no side effects, it just echoes the structured evaluation
// back into the agent's context so it can reference it when writing the report.
export function assessCredibility(evaluation: CredibilityAssessment) {
  return {
    status: "evaluation_recorded",
    evaluation,
  };
}

export const assessCredibilityTool = tool({
  name: "assess_credibility",
  description:
    "Record your structured credibility assessment AFTER you have investigated the author, " +
    "publication, and claims. Every field must be based on evidence you actually found. " +
    "This tool has no side effects. Its purpose is to make you organize your reasoning " +
    "before writing the final report. Call it exactly once, before save_report.",
  parameters: CredibilityAssessmentSchema,
  execute: async (evaluation: CredibilityAssessment) => {
    log(`[tool] assess_credibility -> ${evaluation.overall_credibility}`);
    return assessCredibility(evaluation);
  },
});

// TEMP: quick schema check (remove when we build the agent)
console.log("assess_credibility tool ready:", assessCredibilityTool.name);