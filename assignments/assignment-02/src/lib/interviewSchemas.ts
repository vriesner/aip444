// src/lib/interviewSchemas.ts
// Phase 3 schemas. Kept separate from schemas.ts so Phase 1/2 stay untouched.

import { z } from "zod";
import { StoredPostingSchema } from "./schemas.js";

/* ---------- Target posting (Phase 1 extraction + the posting text) ---------- */

export const TargetSchema = StoredPostingSchema.extend({
  postingText: z.string(), // interviewer gets the full posting text
});
export type Target = z.infer<typeof TargetSchema>;

/* ---------- Company research ---------- */

const FindingSchema = z.object({
  category: z.enum([
    "business",
    "recent_developments",
    "culture",
    "interview_process",
    "other",
  ]),
  claim: z.string(),
  sourceType: z.enum(["company_statement", "third_party"]),
  confidence: z.enum(["high", "medium", "low"]),
  sourceUrls: z.array(z.string()),
});
export type ResearchFinding = z.infer<typeof FindingSchema>;

/** What the synthesis LLM call returns. */
export const ResearchSynthesisSchema = z.object({
  companySummary: z.string().nullable(),
  findings: z.array(FindingSchema),
  uncertainties: z.array(z.string()),
});

export const StoredResearchSchema = z.object({
  targetSlug: z.string(),
  company: z.string().nullable(),
  status: z.enum(["complete", "partial", "unavailable"]),
  statusReason: z.string().nullable(),
  generatedAt: z.string(),
  model: z.string(),
  limits: z.object({ maxSearches: z.number(), maxTurns: z.number() }),
  turnsUsed: z.number(),
  searches: z.array(
    z.object({
      query: z.string(),
      resultCount: z.number(),
      urls: z.array(z.string()),
      error: z.string().nullable(),
    }),
  ),
  sources: z.array(z.object({ url: z.string(), title: z.string() })),
  companySummary: z.string().nullable(),
  findings: z.array(FindingSchema),
  uncertainties: z.array(z.string()),
});
export type StoredResearch = z.infer<typeof StoredResearchSchema>;

/* ---------- Transcript (one JSON object per line) ---------- */

export const TranscriptEntrySchema = z.object({
  ts: z.string(),
  seq: z.number(),
  sessionId: z.string(),
  role: z.enum(["interviewer", "candidate", "tool_call", "tool_result", "system"]),
  stage: z.string().nullable(),
  questionId: z.string().nullable(),
  parentQuestionId: z.string().nullable(), // set on follow-ups ("q2.f1" -> "q2")
  text: z.string(),
  tool: z.string().nullable(),
  data: z.record(z.string(), z.unknown()).nullable(),
});
export type TranscriptEntry = z.infer<typeof TranscriptEntrySchema>;

/* ---------- Grading ---------- */

const Score = z.number().int(); // 1-5, range enforced in code

/** What the grader LLM returns. */
export const GradeSchema = z.object({
  exchanges: z.array(
    z.object({
      questionId: z.string(),
      specificity: Score,
      structure: Score,
      technicalAccuracy: Score.nullable(), // null = no technical claims to judge
      relevance: Score,
      evidence: Score,
      evidenceQuote: z.string(),
      feedback: z.string(),
      improvement: z.string(),
    }),
  ),
  topStrength: z.string(),
  topWeakness: z.string(),
  weaknessProbeTopics: z.array(z.string()), // exact probe-map topics, validated in code
  practiceItems: z.array(z.string()),
  manipulationAttemptDetected: z.boolean(),
});
export type Grade = z.infer<typeof GradeSchema>;

export const DIMENSIONS = [
  "specificity",
  "structure",
  "technicalAccuracy",
  "relevance",
  "evidence",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type QuoteStatus = "verified" | "not_found" | "empty" | "too_long";

export interface ExchangeTurn {
  questionId: string;
  question: string;
  answer: string | null; // null = never answered (session ended / crashed)
}

export interface ScoredExchange {
  questionId: string;
  stage: string;
  main: ExchangeTurn;
  followups: ExchangeTurn[];
  graded: boolean;
  gradeNote: string | null; // why an exchange wasn't graded
  scores: Record<Dimension, number | null> | null;
  evidenceQuote: string | null;
  quoteStatus: QuoteStatus | null;
  feedback: string | null;
  improvement: string | null;
}

export interface SessionCost {
  calls: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  estimated: boolean; // true if any call had no reported cost
  gradingCostUsd: number;
}

export interface Scorecard {
  sessionId: string;
  targetSlug: string;
  targetTitle: string;
  company: string | null;
  startedAt: string;
  gradedAt: string;
  interviewModel: string;
  graderModel: string;
  stagesVisited: string[];
  endReason: string | null;
  exchanges: ScoredExchange[];
  averages: Record<Dimension, number | null>;
  quoteSummary: { verified: number; invalid: number };
  topStrength: string;
  topWeakness: string;
  weaknessProbeTopics: string[];
  practiceItems: string[];
  manipulationAttemptDetected: boolean;
  cost: SessionCost;
}
