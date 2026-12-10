// src/lib/schemas.ts

import { z } from "zod";

/* ---------- Posting (what the LLM extracts) ---------- */

export const PostingSchema = z.object({
  jobTitle: z.string(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  remoteStatus: z.enum(["remote", "hybrid", "onsite", "not_stated"]),
  requiredSkills: z.array(z.string()),
  preferredSkills: z.array(z.string()),
  experienceLevel: z.enum([
    "internship",
    "entry",
    "junior",
    "intermediate",
    "senior",
    "lead",
    "not_stated",
  ]),
  yearsExperience: z.string().nullable(), // e.g. "3-5 years", exactly as stated
  educationRequirements: z.string().nullable(),
  salary: z
    .object({
      min: z.number().nullable(),
      max: z.number().nullable(),
      currency: z.string().nullable(), // "CAD", "USD", ...
      period: z.enum(["hour", "year", "month", "other"]).nullable(),
      rawText: z.string(), // the salary text as written
    })
    .nullable(),
  responsibilities: z.array(z.string()),
  interviewSignals: z.object({
    processDescription: z.string().nullable(), // explicitly stated interview process
    technicalAssessments: z.array(z.string()), // coding tests, take-homes, etc.
    competenciesAndValues: z.array(z.string()), // "collaborative", "ownership", ...
  }),
});
export type Posting = z.infer<typeof PostingSchema>;

/* ---------- Posting as saved to disk (LLM output + metadata added by code) ---------- */

export const StoredPostingSchema = PostingSchema.extend({
  id: z.string(), // the slug
  sourceFile: z.string(),
  contentHash: z.string(),
  extractedAt: z.string(),
  model: z.string(),
});
export type StoredPosting = z.infer<typeof StoredPostingSchema>;

/* ---------- Manifest ---------- */

export const ManifestSchema = z.record(
  z.string(), // sha256 hash
  z.object({
    slug: z.string(),
    sourceFile: z.string(),
    extractedAt: z.string(),
  }),
);
export type Manifest = z.infer<typeof ManifestSchema>;

/* ---------- Market analysis ---------- */
// The LLM returns posting IDs for each finding; code computes the counts.

const WithIds = { postingIds: z.array(z.string()) };

export const MarketAnalysisSchema = z.object({
  commonRequiredSkills: z.array(z.object({ skill: z.string(), ...WithIds })),
  commonPreferredSkills: z.array(z.object({ skill: z.string(), ...WithIds })),
  experienceLevels: z.array(z.object({ level: z.string(), ...WithIds })),
  educationRequirements: z.array(
    z.object({ requirement: z.string(), ...WithIds }),
  ),
  responsibilityThemes: z.array(
    z.object({ theme: z.string(), description: z.string(), ...WithIds }),
  ),
  emphasizedCompetencies: z.array(
    z.object({ competency: z.string(), ...WithIds }),
  ),
  interviewPatterns: z.array(z.object({ pattern: z.string(), ...WithIds })),
  salaryNotes: z.string().nullable(), // qualitative comparability caveats only; numbers computed in code
  summary: z.string(),
  limitations: z.array(z.string()), // e.g. "only 2 postings listed salary"
});
export type MarketAnalysis = z.infer<typeof MarketAnalysisSchema>;

/* ---------- Final market analysis (computed by application code) ---------- */

export interface MarketFinding {
  skill?: string;
  level?: string;
  requirement?: string;
  theme?: string;
  description?: string;
  competency?: string;
  pattern?: string;
  postingIds: string[];
  count: number;
  percentage: number;
}

export interface SalaryStatistics {
  currency: string;
  period: string;
  min: number;
  max: number;
  median: number;
  postingCount: number;
}

export interface FinalMarketAnalysis {
  generatedAt: string;
  totalPostings: number;

  summary: string;

  requiredSkills: MarketFinding[];
  preferredSkills: MarketFinding[];
  experienceLevels: MarketFinding[];
  educationRequirements: MarketFinding[];
  responsibilityThemes: MarketFinding[];
  emphasizedCompetencies: MarketFinding[];
  interviewPatterns: MarketFinding[];

  salaryStatistics: SalaryStatistics[];
  salaryNotes: string | null;

  limitations: string[];
}

/* ---------- Resume (what the LLM extracts) ---------- */

export const ResumeSchema = z.object({
  skills: z.array(z.string()),
  experience: z.array(
    z.object({
      id: z.string(), // "exp-1", "exp-2", ... in document order
      title: z.string(),
      organization: z.string().nullable(),
      startDate: z.string().nullable(), // as written
      endDate: z.string().nullable(), // as written, or "Present"
      responsibilities: z.array(z.string()),
      achievements: z.array(z.string()),
      technologies: z.array(z.string()),
    }),
  ),
  projects: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      highlights: z.array(z.string()), // every bullet, close to original wording
      technologies: z.array(z.string()), // include TLS, systemd, syslog, JSON Schema, Debian, Vercel...
      outcomes: z.array(z.string()),
    }),
  ),
  education: z.array(
    z.object({
      id: z.string(), // "edu-1", ...
      credential: z.string(),
      institution: z.string().nullable(),
      dates: z.string().nullable(),
      gpa: z.string().nullable(),
    }),
  ),
  certifications: z.array(z.string()),
  accomplishments: z.array(z.string()), // awards, GPA-type items, volunteer, etc.
});
export type Resume = z.infer<typeof ResumeSchema>;

/** Bump whenever ResumeSchema or the resume prompt changes, to invalidate cached resume.json. */
export const RESUME_SCHEMA_VERSION = 2;

export const StoredResumeSchema = ResumeSchema.extend({
  sourceFile: z.string(),
  contentHash: z.string(),
  extractedAt: z.string(),
  model: z.string(),
  schemaVersion: z.number(),
  redactions: z.record(z.string(), z.number()), // counts only, e.g. { email: 1 }
});
export type StoredResume = z.infer<typeof StoredResumeSchema>;

/* ---------- Probe map (what the LLM produces) ---------- */

export const ProbeMapSchema = z.object({
  strengths: z.array(
    z.object({
      skill: z.string(),
      marketFinding: z.string().nullable(), // exact name from market analysis
      resumeRefs: z.array(z.string()), // resume ids, validated in code
      evidenceSummary: z.string(), // what the resume actually says
      storyPrompt: z.string(),
    }),
  ),
  probes: z.array(
    z.object({
      topic: z.string(),
      kind: z.enum(["missing_skill", "vague_claim", "unsupported_skill"]),
      likelyQuestion: z.string(),
      marketFinding: z.string().nullable(),
      resumeRefs: z.array(z.string()),
      evidenceSummary: z.string(),
      preparationStrategy: z.string(),
      triage: z.enum(["talking_point", "needs_work_first"]),
    }),
  ),
  uniqueValue: z.array(
    z.object({
      description: z.string(),
      resumeRefs: z.array(z.string()),
      howToUse: z.string(), // how to bring it up in an interview
    }),
  ),
});
export type ProbeMap = z.infer<typeof ProbeMapSchema>;

/* ---------- Final probe map (counts attached by code) ---------- */

export interface MarketEvidence {
  finding: string;
  count: number;
  totalPostings: number;
}

type WithMarket<T> = T & { marketEvidence: MarketEvidence | null };

export interface FinalProbeMap {
  generatedAt: string;
  model: string;
  resumeHash: string;
  marketGeneratedAt: string;
  strengths: WithMarket<ProbeMap["strengths"][number]>[];
  probes: WithMarket<ProbeMap["probes"][number]>[];
  uniqueValue: ProbeMap["uniqueValue"];
}
