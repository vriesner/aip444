// AIP444 Assignment 01
// review.ts

import OpenAI from "openai";
import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs/promises";
import { exec } from "node:child_process";
import { promisify } from "node:util";

import { read_file, ripgrep } from "./tools.js";

import {
  ReadFileArgsSchema,
  RipgrepArgsSchema,
  ReviewResultSchema,
  REVIEW_JSON_SCHEMA,
  type ReviewResult,
} from "./schemas.js";

const execAsync = promisify(exec);

dotenv.config({
  path: path.resolve(__dirname, "../../.env"),
});

const localTime = new Date().toLocaleString("sv-SE");
console.error("AIP444 Fall 2026 - Assignment 01");
console.error("Victoria Friesner - 116534249");
console.error(`Run Date: ${localTime}`);
console.error("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const REVIEWER_MODEL = "openai/gpt-6-luna";
const JUDGE_MODEL = "deepseek/deepseek-v4.1-flash";

// ---------------------------------------------
// API Key Validation
// ---------------------------------------------
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  console.error("Error: OPENROUTER_API_KEY not found in ../../.env");
  process.exit(1);
}

// ---------------------------------------------
// OpenRouter SDK Initialization
// ---------------------------------------------
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: OPENROUTER_API_KEY,
  maxRetries: 0, // we handle retries ourselves in withRetry()
});

// ---------------------------------------------
// Argument Parsing
// ---------------------------------------------

type ReviewInput = {
  mode: "git" | "file";
  source: string;
  filePath: string;
  outputPath: string;
  debug: boolean;
};

function logDebug(enabled: boolean, message: string): void {
  if (enabled) console.error(message);
}

function printUsage(): void {
  console.log(`
Usage:
  npx tsx review.ts [--debug] [--output filename]
  npx tsx review.ts --file filename [--debug] [--output filename]

Options:
  --file filename    Review a specific file instead of staged Git changes
  --output filename  Choose the HTML report output filename
  --debug            Print diagnostic logs to stderr
  --help             Display this help message
`);
}

function getDefaultOutputPath(): string {
  const now = new Date();

  const pad = (value: number): string => String(value).padStart(2, "0");

  const timestamp = [
    pad(now.getDate()),
    pad(now.getMonth() + 1),
    now.getFullYear(),
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("-");

  return `review-${timestamp}.html`;
}

function parseArguments(args: string[]): {
  filePath?: string;
  outputPath?: string;
  debug: boolean;
  help: boolean;
} {
  let filePath: string | undefined;
  let outputPath: string | undefined;
  let debug = false;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case "--file":
        if (!args[i + 1] || args[i + 1].startsWith("--")) {
          throw new Error("--file requires a filename.");
        }
        filePath = args[++i];
        break;

      case "--output":
        if (!args[i + 1] || args[i + 1].startsWith("--")) {
          throw new Error("--output requires a filename.");
        }
        outputPath = args[++i];
        break;

      case "--debug":
        debug = true;
        break;

      case "--help":
        help = true;
        break;

      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { filePath, outputPath, debug, help };
}

// ---------------------------------------------
// Retry with exponential backoff
// ---------------------------------------------
const MAX_ATTEMPTS = 5;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function retryAfterMs(err: unknown): number | undefined {
  const h = (err as { headers?: unknown }).headers;
  let value: string | null | undefined;
  if (h && typeof (h as Headers).get === "function") {
    value = (h as Headers).get("retry-after");
  } else if (h) {
    value = (h as Record<string, string>)["retry-after"];
  }
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
}

async function withRetry<T>(
  tag: string,
  debug: boolean,
  fn: () => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const e = err as { status?: number; message?: string };
      const status = e.status;
      // No status = connection error or timeout, which is also worth retrying.
      const retryable =
        status === undefined ||
        status === 408 ||
        status === 429 ||
        status >= 500;

      if (!retryable || attempt >= MAX_ATTEMPTS) {
        throw new Error(
          `[${tag}] API request failed after ${attempt} attempt(s) ` +
            `(status ${status ?? "network error"}): ${e.message ?? String(err)}`,
        );
      }

      const backoff = Math.min(30_000, 1000 * 2 ** (attempt - 1));
      const delay = (retryAfterMs(err) ?? backoff) + Math.random() * 250;
      logDebug(
        debug,
        `[${tag}] API error ${status ?? "network"}; ` +
          `retry ${attempt}/${MAX_ATTEMPTS - 1} in ${Math.round(delay)}ms`,
      );
      await sleep(delay);
    }
  }
}

// ---------------------------------------------
// Token usage and cost tracking
// ---------------------------------------------
type UsageTotals = {
  requests: number;
  prompt: number;
  completion: number;
  cost: number;
};

const usageByModel = new Map<string, UsageTotals>();

function recordUsage(
  tag: string,
  debug: boolean,
  model: string,
  usage: OpenAI.CompletionUsage | undefined,
): void {
  const u = usage as (OpenAI.CompletionUsage & { cost?: number }) | undefined;
  const prompt = u?.prompt_tokens ?? 0;
  const completion = u?.completion_tokens ?? 0;
  const cost = typeof u?.cost === "number" ? u.cost : 0;

  const totals = usageByModel.get(model) ?? {
    requests: 0,
    prompt: 0,
    completion: 0,
    cost: 0,
  };
  totals.requests++;
  totals.prompt += prompt;
  totals.completion += completion;
  totals.cost += cost;
  usageByModel.set(model, totals);

  logDebug(
    debug,
    `[${tag}] tokens: ${prompt} in / ${completion} out` +
      (cost ? ` (cost $${cost.toFixed(6)})` : ""),
  );
}

function logUsageSummary(debug: boolean): void {
  if (!debug) return;
  let total = 0;
  logDebug(debug, "---------------- Usage summary ----------------");
  for (const [model, t] of usageByModel) {
    total += t.cost;
    logDebug(
      debug,
      `${model}: ${t.requests} request(s), ${t.prompt} in / ` +
        `${t.completion} out tokens, $${t.cost.toFixed(6)}`,
    );
  }
  logDebug(debug, `Estimated total cost of this review: $${total.toFixed(6)}`);
}

// Extra OpenRouter request fields (not in the OpenAI SDK types, so they are
// spread into the request to avoid excess-property errors).
const OPENROUTER_EXTRAS = {
  usage: { include: true }, // return the real cost in response.usage.cost
};

// ---------------------------------------------
// Input Loading
// ---------------------------------------------
async function loadReviewInput(args: string[]): Promise<ReviewInput | null> {
  const options = parseArguments(args);

  if (options.help) {
    printUsage();
    return null;
  }

  // Save the directory where the user ran the command.
  // File Mode paths should be resolved relative to this directory.
  const invocationDirectory = process.cwd();
  const outputPath = path.resolve(
    process.cwd(),
    options.outputPath ?? getDefaultOutputPath(),
  );

  const { stdout: root } = await execAsync("git rev-parse --show-toplevel");
  process.chdir(root.trim());

  if (options.filePath) {
    const filePath = path.resolve(invocationDirectory, options.filePath);
    logDebug(options.debug, `Reading file: ${filePath}`);

    let source: string;

    try {
      source = await fs.readFile(filePath, "utf8");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      throw new Error(`Cannot read file "${filePath}": ${message}`);
    }

    if (!source.trim()) {
      throw new Error(`File "${filePath}" is empty.`);
    }

    logDebug(options.debug, `Loaded ${source.length} characters from file.`);

    return {
      mode: "file",
      source,
      filePath: path.relative(process.cwd(), filePath),
      outputPath,
      debug: options.debug,
    };
  }

  logDebug(options.debug, "Checking staged Git changes.");

  let source: string;

  try {
    const result = await execAsync(
      "git diff --cached --no-ext-diff --no-prefix",
      {
        cwd: root.trim(),
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    source = result.stdout;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    throw new Error(
      `Could not retrieve staged Git changes. ` +
        `Make sure you are inside a Git repository. Details: ${message}`,
    );
  }

  if (!source.trim()) {
    throw new Error(
      "No staged changes to review. Stage your changes with " +
        '"git add <file>", or use "--file filename".',
    );
  }

  logDebug(
    options.debug,
    `Loaded ${source.length} characters of staged changes.`,
  );

  return {
    mode: "git",
    source,
    filePath: "Staged Git changes",
    outputPath,
    debug: options.debug,
  };
}

// ---------------------------------------------
// Prompts for Reviewers
// ---------------------------------------------
const REVIEW_TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "read_file",
      description:
        "Read a project's source file with line numbers. " +
        "Use start_line and end_line to inspect a specific section.",
      parameters: {
        type: "object",
        properties: {
          file_path: {
            type: "string",
            description: "Path to a file relative to the project directory.",
          },
          start_line: {
            type: "integer",
            minimum: 1,
            description: "Optional first line to read, starting at 1.",
          },
          end_line: {
            type: "integer",
            minimum: 1,
            description: "Optional last line to read, inclusive.",
          },
        },
        required: ["file_path"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ripgrep",
      description:
        "Search project files for text or a regular expression. " +
        "Use this to find related code, usages, or potentially unsafe patterns.",
      parameters: {
        type: "object",
        properties: {
          search_pattern: {
            type: "string",
            description: "Text or regular expression to search for.",
          },
        },
        required: ["search_pattern"],
        additionalProperties: false,
      },
    },
  },
];

const TOOL_INSTRUCTIONS = `
You will receive either a git diff (lines starting with + or - show changes;
paths look like "a/src/x.ts" and "b/src/x.ts", use the path without a/ b/)
or the full contents of a single source file.

You have EXACTLY two tools. No other tools exist; never call any other tool:
- read_file(file_path, start_line?, end_line?): read more of a file, e.g. imports
  or the rest of a function that a diff only partly shows.
- ripgrep(search_pattern): search the project for a pattern, e.g. to find a
  function's definition, its callers, or insecure patterns.
Call tools when context would change your conclusion. Do not call them for
things already visible in the input.

OUTPUT: respond with ONLY a JSON object: {"findings": [...]}.
Each finding: path, line (1-based, in the file as shown), severity
("info" | "warn" | "critical"), category ("security" | "style" |
"correctness" | "maintainability"), issue (what is wrong, why it matters,
and the specific fix).

RULES:
- Report every real problem in your area of focus, including small ones.
  Missing a real issue is worse than reporting a minor one.
- Never invent line numbers, files, or functions. If you are unsure, check
  with a tool; if it still isn't supported, leave it out.
- Return {"findings": []} only if you have carefully checked and found nothing.
`;

const SECURITY_REVIEWER_PROMPT = `
You are "The Security Auditor": paranoid, strict, and unyielding. You treat
every line of code as a potential attack vector.

FOCUS: hardcoded secrets (API keys, tokens, passwords, anything that looks like
"sk-..."), injection (SQL, command, XSS), unsafe file/path handling, missing
authentication or permission checks, sensitive data in logs, insecure
randomness/crypto, dangerous logic errors. Ignore pure style issues.
Hardcoded secrets are ALWAYS "critical". Use ripgrep to look for patterns such
as api_key, secret, password, token, eval(, exec( and read_file to check config.

${TOOL_INSTRUCTIONS}

Before finalizing, you MUST run at least one ripgrep search for secret patterns, 
and use read_file to confirm the line number of anything you report.

EXAMPLE
Input line 9: const apiKey = 'sk-12345-abcde-secret-key';
Output:
{"findings":[{"path":"bad_code.ts","line":9,"severity":"critical",
"category":"security","issue":"An API key is hardcoded in 'apiKey'. Anyone with repo access can use it. Move it to an environment variable (process.env.API_KEY) and rotate the exposed key."}]}
`;

const MAINTAINABILITY_REVIEWER_PROMPT = `
You are "The Maintainability Critic": obsessed with Clean Code, naming, and
DRY. You hate messy code.

FOCUS: vague variable names (x, tmp, data), unused imports/variables/props,
missing imports, long functions, duplication, missing comments on non-obvious
logic, wrong or misleading types (e.g. declared return type differs from what
is returned), magic numbers, refactoring opportunities. Ignore security.
Use read_file to see imports and structure; use ripgrep to check whether a
symbol is used elsewhere before calling it unused.

${TOOL_INSTRUCTIONS}

EXAMPLE
Input line 10: const x = user.id;
Output:
{"findings":[{"path":"bad_code.ts","line":10,"severity":"warn",
"category":"maintainability","issue":"Variable 'x' is meaningless. Rename to 'userId' or return user.id directly."}]}
`;

// ---------------------------------------------
// Tool Execution
// ---------------------------------------------
async function executeReviewerTool(
  tag: string, // "Security", "Maintainability", "Judge"
  toolName: string,
  rawArguments: string,
  debug: boolean,
): Promise<string> {
  logDebug(debug, `[${tag}] Calling ${toolName}(${rawArguments})`);

  let args: unknown;

  try {
    args = JSON.parse(rawArguments);
  } catch {
    return "Error: Tool arguments were not valid JSON.";
  }

  let result: string;

  switch (toolName) {
    case "read_file": {
      const parsed = ReadFileArgsSchema.safeParse(args);

      if (!parsed.success) {
        return `Invalid read_file arguments: ${parsed.error.message}`;
      }

      result = await read_file({
        file_path: parsed.data.file_path,
        ...(parsed.data.start_line != null
          ? { start_line: parsed.data.start_line }
          : {}),
        ...(parsed.data.end_line != null
          ? { end_line: parsed.data.end_line }
          : {}),
      });
      break;
    }

    case "ripgrep": {
      const parsed = RipgrepArgsSchema.safeParse(args);

      if (!parsed.success) {
        return `Invalid ripgrep arguments: ${parsed.error.message}`;
      }

      result = await ripgrep(parsed.data);
      break;
    }

    default:
      return `Error: Unknown tool "${toolName}".`;
  }

  const preview = result.split("\n").slice(0, 15).join("\n");
  logDebug(
    debug,
    `[Tool] ${toolName} returned ${result.length} chars, ` +
      `${result.split("\n").length} lines:\n${preview}`,
  );
  return result;
}

async function runReviewer(
  reviewerName: string,
  systemPrompt: string,
  reviewInput: ReviewInput,
): Promise<ReviewResult> {
  const { debug, source, filePath } = reviewInput;

  logDebug(debug, `[${reviewerName}] started`);

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: [
        `Review mode: ${reviewInput.mode}`,
        `Source path: ${filePath}`,
        "",
        "Review the following code or Git diff.",
        "Use tools when additional context is needed.",
        "Do not assume that a diff contains the entire file.",
        "",
        source,
      ].join("\n"),
    },
  ];

  const maxTurns = 8;

  for (let turn = 1; turn <= maxTurns; turn++) {
    logDebug(debug, `[${reviewerName}] model request ${turn}/${maxTurns}`);

    const response = await withRetry(reviewerName, debug, () =>
      openai.chat.completions.create({
        model: REVIEWER_MODEL,
        messages,
        tools: REVIEW_TOOLS,
        tool_choice: "auto",
        temperature: 0,
        response_format: {
          type: "json_schema",
          json_schema: REVIEW_JSON_SCHEMA,
        },
        ...OPENROUTER_EXTRAS,
      }),
    );
    recordUsage(reviewerName, debug, REVIEWER_MODEL, response.usage);

    const message = response.choices[0]?.message;
    if (!message) {
      throw new Error(`[${reviewerName}] returned an empty response.`);
    }

    messages.push(message);

    if (message.tool_calls?.length) {
      for (const toolCall of message.tool_calls) {
        if (toolCall.type !== "function") continue;

        const toolResult = await executeReviewerTool(
          reviewerName,
          toolCall.function.name,
          toolCall.function.arguments,
          debug,
        );

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: toolResult,
        });
      }
      continue;
    }

    const rawContent = message.content;
    if (!rawContent) {
      throw new Error(`[${reviewerName}] returned no JSON content.`);
    }

    let json: unknown;
    try {
      json = JSON.parse(rawContent);
    } catch {
      throw new Error(
        `[${reviewerName}] returned invalid JSON: ${rawContent.slice(0, 200)}`,
      );
    }

    logDebug(
      debug,
      `[${reviewerName}] raw JSON before Judge:\n${JSON.stringify(json, null, 2)}`,
    );

    const validated = ReviewResultSchema.safeParse(json);
    if (!validated.success) {
      throw new Error(
        `[${reviewerName}] returned invalid findings:\n${validated.error.message}`,
      );
    }

    logDebug(
      debug,
      `[${reviewerName}] finished with ${validated.data.findings.length} finding(s)`,
    );
    return validated.data;
  }

  throw new Error(
    `[${reviewerName}] exceeded the maximum of ${maxTurns} model requests.`,
  );
}

async function runBothReviewers(
  reviewInput: ReviewInput,
): Promise<[ReviewResult, ReviewResult]> {
  logDebug(reviewInput.debug, "Starting both reviewers in parallel.");

  const [securityResult, maintainabilityResult] = await Promise.all([
    runReviewer("Security Auditor", SECURITY_REVIEWER_PROMPT, reviewInput),
    runReviewer(
      "Maintainability Critic",
      MAINTAINABILITY_REVIEWER_PROMPT,
      reviewInput,
    ),
  ]);

  logDebug(reviewInput.debug, "Both reviewers completed.");

  return [securityResult, maintainabilityResult];
}

const JUDGE_PROMPT = `
You are the "Lead Developer" (the Judge): extremely experienced, pragmatic,
empathetic but firm. You are interested in moving the project forward.

You receive the original code or git diff, plus two JSON arrays of findings:
one from a Security Auditor and one from a Maintainability Critic.
You have exactly ONE tool: read_file(file_path, start_line?, end_line?).
Use it only when you need to verify a claim. No other tools exist.

YOUR TASKS
- Review and qualify: check every finding against the code; remove false ones.
- De-duplicate: merge findings that describe the same problem.
- Filter: drop hallucinations, bad advice, and nitpicks too minor to bother with.
- Clarify: rewrite confusing wording.
- Resolve conflicts: if reviewers disagree, decide, and say why.
- Keep path and line numbers accurate.
- Before accepting any claim that something is unused or never called, verify it 
with read_file.

OUTPUT
Respond with ONLY one complete HTML document: <!DOCTYPE html> through </html>.
No markdown fences, no commentary before or after. All CSS in one inline
<style> tag. No external resources, fonts, scripts, or images.

DESIGN GUIDANCE (make it beautiful)
- Modern system font stack, generous spacing, max-width ~960px, centered.
- Header: title, reviewed file/mode, date.
- Summary cards: total findings and counts for critical / warn / info.
- Findings grouped by severity (critical first). Each is a card with a
  color-coded badge (critical red, warn amber, info blue), path:line in
  monospace, category tag, a clear explanation, and a suggested fix in a
  <pre><code> block.
- A short "Lead Developer's Verdict" section: overall assessment, what to fix
  first, and any findings you removed or merged and why.
- A friendly "No issues found" state if nothing remains.
- Responsive and print-friendly.
- Escape code in HTML entities (&lt; &gt; &amp;).
`;

const JUDGE_TOOLS = REVIEW_TOOLS.filter(
  (t) => t.type === "function" && t.function.name === "read_file",
);

function stripCodeFence(text: string): string {
  return text
    .trim()
    .replace(/^```(?:html)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
}

async function runJudge(
  reviewInput: ReviewInput,
  securityResult: ReviewResult,
  maintainabilityResult: ReviewResult,
): Promise<string> {
  const { debug } = reviewInput;
  logDebug(debug, "[Judge] started");

  const judgeInput = {
    mode: reviewInput.mode,
    sourcePath: reviewInput.filePath,
    source: reviewInput.source,
    securityFindings: securityResult.findings,
    maintainabilityFindings: maintainabilityResult.findings,
    reportDate: new Date().toLocaleString(),
  };

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: JUDGE_PROMPT },
    {
      role: "user",
      content:
        "Evaluate this code and the reviewer findings, then write the final HTML report.\n\n" +
        JSON.stringify(judgeInput, null, 2),
    },
  ];

  const maxTurns = 6;

  for (let turn = 1; turn <= maxTurns; turn++) {
    logDebug(debug, `[Judge] model request ${turn}/${maxTurns}`);

    const response = await withRetry("Judge", debug, () =>
      openai.chat.completions.create({
        model: JUDGE_MODEL,
        messages,
        tools: JUDGE_TOOLS,
        tool_choice: "auto",
        temperature: 0.2,
        ...OPENROUTER_EXTRAS,
      }),
    );
    recordUsage("Judge", debug, JUDGE_MODEL, response.usage);

    const message = response.choices[0]?.message;
    if (!message) throw new Error("[Judge] returned an empty response.");

    messages.push(message);

    if (message.tool_calls?.length) {
      for (const toolCall of message.tool_calls) {
        if (toolCall.type !== "function") continue;
        const toolResult = await executeReviewerTool(
          "Judge", // <-- tag was missing
          toolCall.function.name,
          toolCall.function.arguments,
          debug,
        );
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: toolResult,
        });
      }
      continue;
    }

    if (!message.content) throw new Error("Judge returned no HTML.");

    const html = stripCodeFence(message.content);
    if (!/<html[\s>]/i.test(html)) {
      throw new Error("Judge output did not look like an HTML document.");
    }

    logDebug(debug, `[Judge] finished (${html.length} characters of HTML)`);
    return html;
  }

  throw new Error(`Judge exceeded the maximum of ${maxTurns} model requests.`);
}

// ---------------------------------------------
// HTML Review Report
// ---------------------------------------------
async function writeHtmlReport(
  reviewInput: ReviewInput,
  html: string,
): Promise<void> {
  await fs.mkdir(path.dirname(reviewInput.outputPath), { recursive: true });
  await fs.writeFile(reviewInput.outputPath, html, "utf8");
  console.log(`HTML report written to: ${reviewInput.outputPath}`);
}

// ---------------------------------------------
// Main Function
// ---------------------------------------------
async function main(): Promise<void> {
  try {
    const reviewInput = await loadReviewInput(process.argv.slice(2));

    if (!reviewInput) {
      return;
    }

    console.error(`Input mode: ${reviewInput.mode}`);
    console.error(`Source: ${reviewInput.filePath}`);
    console.error(`Input length: ${reviewInput.source.length} characters`);
    console.error(`Report destination: ${reviewInput.outputPath}`);

    const [securityResult, maintainabilityResult] =
      await runBothReviewers(reviewInput);

    const finalHtml = await runJudge(
      reviewInput,
      securityResult,
      maintainabilityResult,
    );
    await writeHtmlReport(reviewInput, finalHtml);

    console.error(`Security findings: ${securityResult.findings.length}`);
    console.error(
      `Maintainability findings: ${maintainabilityResult.findings.length}`,
    );
    logUsageSummary(reviewInput.debug);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}

main();
