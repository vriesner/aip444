// AIP444 Assignment 01
// review.ts

import OpenAI from "openai";
import dotenv from "dotenv";
import path from "node:path";
import fs from "node:fs/promises";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { zodFunction } from "openai/helpers/zod";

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

  const pad = (value: number): string =>
    String(value).padStart(2, "0");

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
async function loadReviewInput(
  args: string[],
): Promise<ReviewInput | null> {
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
    const filePath = path.resolve(
      process.cwd(),
      options.filePath,
    );

    logDebug(options.debug, `Reading file: ${filePath}`);

    let source: string;

    try {
      source = await fs.readFile(filePath, "utf8");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);

      throw new Error(`Cannot read file "${filePath}": ${message}`);
    }

    if (!source.trim()) {
      throw new Error(`File "${filePath}" is empty.`);
    }

    logDebug(
      options.debug,
      `Loaded ${source.length} characters from file.`,
    );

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
    const result = await execAsync(
      "git diff --cached --no-ext-diff",
      {
        maxBuffer: 10 * 1024 * 1024,
      },
    );

    source = result.stdout;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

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

async function main(): Promise<void> {
  try {
    const reviewInput = await loadReviewInput(
      process.argv.slice(2),
    );

    if (!reviewInput) {
      return;
    }

    // Temporary output for testing Step 2.
    console.log(`Input mode: ${reviewInput.mode}`);
    console.log(`Source: ${reviewInput.filePath}`);
    console.log(`Input length: ${reviewInput.source.length} characters`);
    console.log(`Report destination: ${reviewInput.outputPath}`);
    console.log(`Debug mode: ${reviewInput.debug}`);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error(`Error: ${message}`);
    process.exitCode = 1;
  }
}

main();