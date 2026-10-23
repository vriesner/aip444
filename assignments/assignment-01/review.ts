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
const JUDGE_MODEL = "REPLACE_WITH_JUDGE_MODEL";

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

const SECURITY_REVIEWER_PROMPT = `
You are a senior application security auditor.

Review the supplied code for security vulnerabilities, including:
- Hardcoded credentials, API keys, and secrets
- Injection vulnerabilities
- Unsafe file, path, and command handling
- Authentication and authorization weaknesses
- Sensitive data exposure
- Insecure error handling and unsafe dependencies where evidence is available

Use read_file and ripgrep to inspect relevant code when needed.
Do not report speculative issues as confirmed vulnerabilities.
Only report actionable findings supported by code evidence.

Return a JSON object with a "findings" array. Every finding must contain:
- path: file path
- line: one-based line number
- severity: "info", "warn", or "critical"
- category: "security", "style", "correctness", or "maintainability"
- issue: specific explanation and practical fix

Use "critical" only for serious, well-supported risks.
Return an empty findings array if no actionable issues are found.
`;

const MAINTAINABILITY_REVIEWER_PROMPT = `
You are a senior software engineer conducting a code quality review.

Review the supplied code for:
- Logic errors and incorrect behavior
- Poor error handling
- Duplication and unnecessary complexity
- Confusing names or difficult-to-maintain structures
- Fragile assumptions and edge cases
- Style problems that materially affect readability or reliability

Use read_file and ripgrep to inspect relevant code and usages when needed.
Avoid subjective nitpicks and do not invent problems.
Only report actionable findings supported by code evidence.

Return a JSON object with a "findings" array. Every finding must contain:
- path: file path
- line: one-based line number
- severity: "info", "warn", or "critical"
- category: "security", "style", "correctness", or "maintainability"
- issue: specific explanation and practical fix

Use "critical" only for serious, well-supported issues.
Return an empty findings array if no actionable issues are found.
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
You are the Judge in a multi-reviewer code review system.

You will receive the code or Git diff and the findings from:
1. A Security Auditor
2. A Maintainability Critic

Your responsibilities:
- Evaluate each finding against the supplied code and evidence.
- Remove duplicate findings.
- Reject unsupported, speculative, or incorrect findings.
- Combine overlapping findings when appropriate.
- Preserve distinct actionable issues.
- Keep each finding's path and one-based line number accurate.
- Use only the allowed severity and category values.

Return a JSON object with a "findings" array. Every finding must contain:
- path: file path
- line: one-based line number
- severity: "info", "warn", or "critical"
- category: "security", "style", "correctness", or "maintainability"
- issue: a specific explanation and practical fix

Do not invent findings to make the report appear more complete.
Return an empty findings array if no actionable issues remain.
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
    );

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
