// AIP444 Assignment 01
// schemas.ts


import { z } from "zod";

// --------------------------------------------------
// Structured review findings
// --------------------------------------------------

export const FindingSchema = z.object({
  path: z.string().describe(
    "Path of the file containing the issue.",
  ),

  line: z.number().int().min(1).describe(
    "One-based line number where the issue occurs.",
  ),

  severity: z.enum([
    "info",
    "warn",
    "critical",
  ]).describe(
    "Impact of the issue: informational, warning, or critical.",
  ),

  category: z.enum([
    "security",
    "style",
    "correctness",
    "maintainability",
  ]).describe(
    "Primary category of the finding.",
  ),

  issue: z.string().min(1).describe(
    "A specific explanation of the problem and a practical fix.",
  ),
});

export const ReviewResultSchema = z.object({
  findings: z.array(FindingSchema).describe(
    "Actionable issues supported by evidence in the reviewed code.",
  ),
});

export type Finding = z.infer<typeof FindingSchema>;
export type ReviewResult = z.infer<typeof ReviewResultSchema>;

// --------------------------------------------------
// Tool argument schemas
// --------------------------------------------------

export const ReadFileArgsSchema = z.object({
  file_path: z.string().describe(
    "Path to a file inside the project.",
  ),

  start_line: z.number().int().positive().optional().describe(
    "Optional first line to read, starting at 1.",
  ),

  end_line: z.number().int().positive().optional().describe(
    "Optional last line to read, inclusive.",
  ),
});

export const RipgrepArgsSchema = z.object({
  search_pattern: z.string().min(1).describe(
    "Text or regular expression to search for in the project.",
  ),
});

export type ReadFileArgs = z.infer<typeof ReadFileArgsSchema>;
export type RipgrepArgs = z.infer<typeof RipgrepArgsSchema>;
