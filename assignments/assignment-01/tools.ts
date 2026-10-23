// AIP444 Assignment 01
// tools.ts

import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const MAX_FILE_CHARS = 12_000;
const MAX_FILE_LINES = 200;
const MAX_SEARCH_CHARS = 12_000;

type ReadFileArgs = {
  file_path: string;
  start_line?: number;
  end_line?: number;
};

type RipgrepArgs = {
  search_pattern: string;
};

function isInsideProject(filePath: string): boolean {
  const relativePath = path.relative(process.cwd(), filePath);

  return (
    relativePath !== "" &&
    !relativePath.startsWith(`..${path.sep}`) &&
    relativePath !== ".." &&
    !path.isAbsolute(relativePath)
  );
}

// --------------------------------------------------
// Tool 1: read_file
// --------------------------------------------------
export async function read_file(
  args: ReadFileArgs,
): Promise<string> {
  const filePath = path.resolve(process.cwd(), args.file_path);

  if (!isInsideProject(filePath)) {
    return "Error: The requested file must be inside the project directory.";
  }

  if (
    args.start_line !== undefined &&
    (!Number.isInteger(args.start_line) || args.start_line < 1)
  ) {
    return "Error: start_line must be a positive integer.";
  }

  if (
    args.end_line !== undefined &&
    (!Number.isInteger(args.end_line) || args.end_line < 1)
  ) {
    return "Error: end_line must be a positive integer.";
  }

  if (
    args.start_line !== undefined &&
    args.end_line !== undefined &&
    args.end_line < args.start_line
  ) {
    return "Error: end_line cannot be before start_line.";
  }

  try {
    const content = await fs.readFile(filePath, "utf8");
    const lines = content.split(/\r?\n/);

    const start = args.start_line ?? 1;
    const end = Math.min(
      args.end_line ?? start + MAX_FILE_LINES - 1,
      start + MAX_FILE_LINES - 1,
      lines.length,
    );

    const selectedLines = lines
      .slice(start - 1, end)
      .map((line, index) => `${start + index}: ${line}`)
      .join("\n");

    if (!selectedLines) {
      return `No lines found. The file contains ${lines.length} lines.`;
    }

    let result = selectedLines;

    if (result.length > MAX_FILE_CHARS) {
      result =
        result.substring(0, MAX_FILE_CHARS) +
        "\n...[truncated: file output limit reached]";
    }

    return [
      `File: ${path.relative(process.cwd(), filePath)}`,
      `Lines: ${start}-${Math.min(end, lines.length)} of ${lines.length}`,
      result,
    ].join("\n");
  } catch (error) {
    const message =
      error instanceof Error ? error.message : String(error);

    return `Error reading file: ${message}`;
  }
}

// --------------------------------------------------
// Tool 2: ripgrep
// --------------------------------------------------
export async function ripgrep(
  args: RipgrepArgs,
): Promise<string> {
  if (!args.search_pattern.trim()) {
    return "Error: search_pattern cannot be empty.";
  }

  try {
    const { stdout } = await execFileAsync(
      "rg",
      [
        "--line-number",
        "--column",
        "--no-heading",
        "--color",
        "never",
        "--max-count",
        "20",
        "--glob",
        "!.git/**",
        "--glob",
        "!node_modules/**",
        "--glob",
        "!dist/**",
        "--glob",
        "!build/**",
        "--",
        args.search_pattern,
        ".",
      ],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
      },
    );

    const output = stdout.trim();

    if (!output) {
      return "No matches found.";
    }

    if (output.length > MAX_SEARCH_CHARS) {
      return (
        output.substring(0, MAX_SEARCH_CHARS) +
        "\n...[truncated: search output limit reached]"
      );
    }

    return output;
  } catch (error: unknown) {
    const result = error as {
      code?: number | string;
      stdout?: string;
      message?: string;
    };

    // ripgrep exits with code 1 when no matches are found.
    if (result.code === 1) {
      return "No matches found.";
    }

    return (
      `Error running ripgrep: ${result.message ?? String(error)}\n` +
      "Check that ripgrep (rg) is installed and available on PATH."
    );
  }
}