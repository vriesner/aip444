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
  type Finding,
  type ReviewResult,
} from "./schemas.js";

const execAsync = promisify(exec);

dotenv.config({
  path: path.resolve(__dirname, "../../.env"),
});

console.log("AIP444 Fall 2026 - Assignment 01");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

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
  if (enabled) {
    console.error(`[Debug] ${message}`);
  }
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
// Input Loading
// ---------------------------------------------
async function loadReviewInput(args: string[]): Promise<ReviewInput | null> {
  const options = parseArguments(args);

  if (options.help) {
    printUsage();
    return null;
  }

  const outputPath = path.resolve(
    process.cwd(),
    options.outputPath ?? getDefaultOutputPath(),
  );

  if (options.filePath) {
    const filePath = path.resolve(process.cwd(), options.filePath);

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
      filePath,
      outputPath,
      debug: options.debug,
    };
  }

  logDebug(options.debug, "Checking staged Git changes.");

  let source: string;

  try {
    const result = await execAsync("git diff --cached --no-ext-diff", {
      maxBuffer: 10 * 1024 * 1024,
    });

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
  toolName: string,
  rawArguments: string,
  debug: boolean,
): Promise<string> {
  logDebug(debug, `Tool call: ${toolName}`);
  logDebug(debug, `Tool arguments: ${rawArguments}`);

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

  logDebug(debug, `Tool output (${toolName}):\n${result}`);
  return result;
}

async function runReviewer(
  reviewerName: string,
  systemPrompt: string,
  reviewInput: ReviewInput,
): Promise<ReviewResult> {
  const { debug, source, filePath } = reviewInput;

  logDebug(debug, `${reviewerName}: started`);

  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    {
      role: "system",
      content: systemPrompt,
    },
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

  try {
    for (let turn = 1; turn <= maxTurns; turn++) {
      logDebug(debug, `${reviewerName}: model request ${turn}/${maxTurns}`);

      const response = await openai.chat.completions.create({
        model: REVIEWER_MODEL,
        messages,
        tools: REVIEW_TOOLS,
        tool_choice: "auto",
        temperature: 0,
        response_format: { type: "json_object" },
      });

      const message = response.choices[0]?.message;

      if (!message) {
        throw new Error(`${reviewerName} returned an empty response.`);
      }

      messages.push(message);

      if (message.tool_calls?.length) {
        for (const toolCall of message.tool_calls) {
          if (toolCall.type !== "function") continue;

          const toolResult = await executeReviewerTool(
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
        throw new Error(`${reviewerName} returned no JSON content.`);
      }

      logDebug(
        debug,
        `${reviewerName} raw JSON before Judge:\n` +
          JSON.stringify(JSON.parse(rawContent), null, 2),
      );

      const json: unknown = JSON.parse(rawContent);
      const validated = ReviewResultSchema.safeParse(json);

      if (!validated.success) {
        throw new Error(
          `${reviewerName} returned invalid findings:\n` +
            validated.error.message,
        );
      }

      logDebug(
        debug,
        `${reviewerName}: finished with ` +
          `${validated.data.findings.length} finding(s)`,
      );

      return validated.data;
    }

    throw new Error(
      `${reviewerName} exceeded the maximum of ${maxTurns} model requests.`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logDebug(debug, `${reviewerName}: failed — ${message}`);
    throw error;
  }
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
You are the "Lead Developer": extremely experienced, pragmatic, empathetic but
firm. You judge two reviewers' findings and write the final report.

You receive the original code/diff and two JSON arrays of findings. You may use
read_file (only tool available) to verify claims.

Tasks: verify each finding against the code and drop false ones; merge
duplicates; remove nitpicks too minor to bother with; clarify confusing wording;
resolve conflicts between reviewers and say which side you took; keep path and
line accurate.

OUTPUT: ONLY a complete, single-file HTML document (inline <style>, no external
resources, no markdown fences). Make it beautiful: clean modern typography,
a header with the file/mode and date, summary cards with counts per severity,
color-coded severity badges (critical red, warn amber, info blue), findings
grouped by severity, each with path:line, category, explanation, and a suggested
fix in a <pre><code> block, a short "Lead Developer's verdict" paragraph, and a
friendly "No issues found" state. Escape all code with HTML entities.
Responsive and printable.
`;

async function runJudge(
  reviewInput: ReviewInput,
  securityResult: ReviewResult,
  maintainabilityResult: ReviewResult,
): Promise<ReviewResult> {
  logDebug(reviewInput.debug, "Judge: started.");

  const judgeInput = {
    mode: reviewInput.mode,
    sourcePath: reviewInput.filePath,
    source: reviewInput.source,
    securityFindings: securityResult.findings,
    maintainabilityFindings: maintainabilityResult.findings,
  };

  const response = await openai.chat.completions.create({
    model: JUDGE_MODEL,
    messages: [
      {
        role: "system",
        content: JUDGE_PROMPT,
      },
      {
        role: "user",
        content:
          "Evaluate the following code and reviewer findings. " +
          "Return the final validated findings as JSON.\n\n" +
          JSON.stringify(judgeInput, null, 2),
      },
    ],
    temperature: 0,
    response_format: { type: "json_object" },
  });

  const rawContent = response.choices[0]?.message.content;

  if (!rawContent) {
    throw new Error("Judge returned no JSON content.");
  }

  const parsedJson: unknown = JSON.parse(rawContent);

  logDebug(
    reviewInput.debug,
    "Judge raw JSON:\n" + JSON.stringify(parsedJson, null, 2),
  );

  const validated = ReviewResultSchema.safeParse(parsedJson);

  if (!validated.success) {
    throw new Error(
      "Judge returned invalid findings:\n" + validated.error.message,
    );
  }

  logDebug(
    reviewInput.debug,
    `Judge: finished with ${validated.data.findings.length} final finding(s).`,
  );

  return validated.data;
}

// ---------------------------------------------
// HTML Review Report
// ---------------------------------------------
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}


async function writeHtmlReport(
  reviewInput: ReviewInput,
  result: ReviewResult,
): Promise<void> {
  const findings = result.findings;

  const severityCounts = {
    critical: findings.filter((f) => f.severity === "critical").length,
    warn: findings.filter((f) => f.severity === "warn").length,
    info: findings.filter((f) => f.severity === "info").length,
  };

  const findingsHtml = findings.length
    ? findings.map((finding) => `
      <tr>
        <td>
          <span class="severity ${escapeHtml(finding.severity)}">
            ${escapeHtml(finding.severity.toUpperCase())}
          </span>
        </td>
        <td>${escapeHtml(finding.category)}</td>
        <td>
          <code>${escapeHtml(finding.path)}</code>
          <div class="line">Line ${finding.line}</div>
        </td>
        <td>${escapeHtml(finding.issue)}</td>
      </tr>
    `).join("\n")
    : `
      <tr>
        <td colspan="4" class="empty">
          No actionable findings were identified.
        </td>
      </tr>
    `;

  const generatedAt = new Date().toLocaleString();

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AI Code Review Report</title>
  <style>
    :root {
      color-scheme: light;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI",
        sans-serif;
      color: #202938;
      background: #f3f5f8;
    }

    body {
      margin: 0;
      padding: 32px 16px;
    }

    main {
      max-width: 1200px;
      margin: 0 auto;
    }

    header, .summary, .report-table {
      background: white;
      border: 1px solid #dfe4ec;
      border-radius: 10px;
    }

    header {
      padding: 24px;
      margin-bottom: 20px;
    }

    h1 {
      margin: 0 0 8px;
      font-size: 1.8rem;
    }

    .muted, .line {
      color: #667085;
      font-size: 0.9rem;
    }

    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: 24px;
      padding: 20px 24px;
      margin-bottom: 20px;
    }

    .metric {
      min-width: 100px;
    }

    .metric strong {
      display: block;
      font-size: 1.5rem;
    }

    .report-table {
      overflow-x: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th, td {
      padding: 14px 16px;
      text-align: left;
      vertical-align: top;
      border-bottom: 1px solid #e7eaf0;
      overflow-wrap: anywhere;
    }

    th {
      background: #f8fafc;
      font-size: 0.85rem;
    }

    tr:last-child td {
      border-bottom: 0;
    }

    code {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .severity {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 5px;
      font-size: 0.75rem;
      font-weight: 700;
    }

    .critical {
      background: #fee2e2;
      color: #991b1b;
    }

    .warn {
      background: #fef3c7;
      color: #92400e;
    }

    .info {
      background: #dbeafe;
      color: #1e40af;
    }

    .empty {
      padding: 28px;
      text-align: center;
      color: #667085;
    }

    footer {
      padding: 20px 4px;
      color: #667085;
      font-size: 0.85rem;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>AI Code Review Report</h1>
      <div class="muted">Generated: ${escapeHtml(generatedAt)}</div>
      <p><strong>Mode:</strong> ${escapeHtml(reviewInput.mode)}</p>
      <p><strong>Source:</strong> ${escapeHtml(reviewInput.filePath)}</p>
    </header>

    <section class="summary" aria-label="Finding summary">
      <div class="metric">
        <strong>${findings.length}</strong>
        Total findings
      </div>
      <div class="metric">
        <strong>${severityCounts.critical}</strong>
        Critical
      </div>
      <div class="metric">
        <strong>${severityCounts.warn}</strong>
        Warnings
      </div>
      <div class="metric">
        <strong>${severityCounts.info}</strong>
        Informational
      </div>
    </section>

    <section class="report-table">
      <table>
        <thead>
          <tr>
            <th>Severity</th>
            <th>Category</th>
            <th>Location</th>
            <th>Finding and recommended fix</th>
          </tr>
        </thead>
        <tbody>
          ${findingsHtml}
        </tbody>
      </table>
    </section>

    <footer>
      Generated by the AI Code Review tool. Findings should be verified
      before making code changes.
    </footer>
  </main>
</body>
</html>`;

  await fs.mkdir(path.dirname(reviewInput.outputPath), {
    recursive: true,
  });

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

    console.log(`Input mode: ${reviewInput.mode}`);
    console.log(`Source: ${reviewInput.filePath}`);
    console.log(`Input length: ${reviewInput.source.length} characters`);
    console.log(`Report destination: ${reviewInput.outputPath}`);

    const [securityResult, maintainabilityResult] =
      await runBothReviewers(reviewInput);

    const finalResult = await runJudge(
      reviewInput,
      securityResult,
      maintainabilityResult,
    ); await writeHtmlReport(reviewInput, finalResult);

    console.log(`Security findings: ${securityResult.findings.length}`);
    console.log(
      `Maintainability findings: ${maintainabilityResult.findings.length}`,
    );
    console.log(`Final findings after Judge: ${finalResult.findings.length}`);

  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}

main();
