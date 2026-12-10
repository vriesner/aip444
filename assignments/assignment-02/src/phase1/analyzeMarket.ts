// src/phase1/analyzeMarket.ts

import path from "node:path";
import { formatSummary } from "../lib/cost.js";

import {
  ensureDir,
  fileExists,
  listFiles,
  makeSlug,
  PATHS,
  readJson,
  sha256,
  writeJson,
  writeText,
} from "../lib/files.js";

import {
  ManifestSchema,
  MarketAnalysisSchema,
  StoredPostingSchema,
  type Manifest,
  type StoredPosting,
  type MarketFinding,
  type SalaryStatistics,
  type FinalMarketAnalysis,
} from "../lib/schemas.js";

import { MODELS, structuredCall } from "../lib/llm.js";
import { extractPdfText, readFileBytes } from "../lib/pdf.js";
import { extractPosting } from "./extractPosting.js";
import { renderMarketReport } from "./renderMarketReport.js";
import { debug, info, warn } from "../lib/log.js";

const MARKET_PROMPT = `
You are a job-market research analyst.

Analyze the supplied collection of extracted job postings.

RULES:
- Use only the supplied posting data.
- Never invent companies, skills, requirements, or interview practices.
- Only use posting IDs that appear in the supplied data.
- Return the original IDs associated with each finding.
- Normalize equivalent skill names into consistent names.
  For example, "JavaScript" and "JS" may be grouped together.
- Merge variants of the same technology into one entry (for example "C#" and
  ".NET (C#)"). Use specific technology names, not vague categories such as
  "AI development tools", unless that exact phrase is required in the posting.
- Do not combine unrelated skills.
- Keep required skills and preferred skills separate.
- Never classify a preferred skill as required.
- Only include skills appearing in at least TWO distinct postings.
- Treat "entry" and "junior" experience levels as the same group,
  "entry/junior".
- Only include experience levels and education requirements supported
  by at least TWO distinct postings.
- Group education requirements into broad categories (for example
  "Bachelor's degree in Computer Science or related field", "College diploma",
  "No degree stated") before counting.
- Responsibility themes must be supported by at least TWO postings.
- Emphasized competencies must be explicitly supported by at least
  TWO postings.
- Interview patterns must be explicitly mentioned in at least
  TWO postings.
- Interview patterns must describe interview stages, formats, or assessments
  (for example technical interview, coding test, case study), not hiring
  logistics or response timelines.
- Do not infer interview assessments from ordinary job responsibilities.
- Use concise, meaningful descriptions for responsibility themes.
- summary must be 2-3 sentences describing the most common skills,
  experience levels and kinds of roles. Never return an empty summary.
- Do not calculate counts or percentages. The application will calculate
  them from the posting IDs.
- Do not invent salary statistics. Salary calculations are performed
  separately by the application. Set salaryNotes to null.
- Do not write any limitations about salary; the application adds those.
- If no supported findings exist for a category, return an empty array.
- In limitations, identify relevant data limitations without inventing facts.

Return only structured data matching the supplied schema.
`;

/** Currency is only trusted if the salary text itself names it. */
function resolveCurrency(rawText: string): string | null {
  const t = rawText.toUpperCase();
  if (/\bCAD\b|\bCA\$|\bC\$|CANADIAN/.test(t)) return "CAD";
  if (/\bUSD\b|\bUS\$|\bU\.S\.|US DOLLAR/.test(t)) return "USD";
  return null;
}

function calculateMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  return sorted[middle];
}

function calculateSalaryStatistics(
  postings: StoredPosting[],
): SalaryStatistics[] {
  const groups = new Map<
    string,
    { currency: string; period: string; values: number[]; midpoints: number[] }
  >();

  for (const posting of postings) {
    const s = posting.salary;
    if (!s || !s.period || s.period === "other") continue;

    const nums = [s.min, s.max].filter((n): n is number => n !== null);
    if (nums.length === 0) continue;

    // Unstated currencies are grouped together but never labelled CAD/USD.
    const currency = s.currency
      ? s.currency.toUpperCase()
      : "currency not stated";
    const key = `${currency}:${s.period}`;
    if (!groups.has(key)) {
      groups.set(key, {
        currency,
        period: s.period,
        values: [],
        midpoints: [],
      });
    }
    const g = groups.get(key)!;
    g.values.push(...nums);
    g.midpoints.push(nums.reduce((a, b) => a + b, 0) / nums.length);
  }

  return [...groups.values()].map((g) => ({
    currency: g.currency,
    period: g.period,
    min: Math.min(...g.values),
    max: Math.max(...g.values),
    median: calculateMedian(g.midpoints),
    postingCount: g.midpoints.length,
  }));
}

function buildFindings(
  findings: Array<{
    postingIds: string[];
    [key: string]: unknown;
  }>,
  validIds: Set<string>,
  totalPostings: number,
): MarketFinding[] {
  return findings
    .map((finding) => {
      // Remove IDs that do not correspond to actual postings.
      const postingIds = [...new Set(finding.postingIds)].filter((id) =>
        validIds.has(id),
      );

      const dropped = new Set(finding.postingIds).size - postingIds.length;
      if (dropped > 0) debug("llm", "dropped unknown posting ids", { dropped });

      const count = postingIds.length;

      return {
        ...finding,
        postingIds,
        count,
        percentage: Number(((count / totalPostings) * 100).toFixed(1)),
      } as MarketFinding;
    })
    .filter((finding) => finding.count >= 2)
    .sort((a, b) => b.count - a.count);
}

export async function analyzeMarket(): Promise<void> {
  // 1. Prepare directories and locate PDF files.

  await Promise.all([
    ensureDir(PATHS.postings),
    ensureDir(PATHS.analysis),
    ensureDir(PATHS.reports),
  ]);

  const pdfs = await listFiles(PATHS.inputPostings, ".pdf");

  if (pdfs.length === 0) {
    throw new Error(
      `No PDF job postings found in ${PATHS.inputPostings}. ` +
        "Add at least two job posting PDFs and try again.",
    );
  }

  info(`Found ${pdfs.length} PDF posting(s).`);

  // 2. Load the extraction manifest.

  let manifest: Manifest = {};

  if (await fileExists(PATHS.postingManifest)) {
    const loaded = await readJson<unknown>(PATHS.postingManifest);
    manifest = ManifestSchema.parse(loaded);
  }

  // 3. Extract new postings, skipping cached files.

  for (const file of pdfs) {
    const name = path.basename(file);

    try {
      const bytes = await readFileBytes(file);
      const hash = sha256(bytes);

      const cached = manifest[hash];

      if (cached) {
        const cachedPath = path.join(PATHS.postings, `${cached.slug}.json`);

        if (await fileExists(cachedPath)) {
          info(`Skipped (already extracted): ${name}`);
          debug("cache", "skipped", { file: name, slug: cached.slug });
          continue;
        }
      }

      info(`Extracting: ${name}`);

      const text = await extractPdfText(bytes, name);
      const posting = await extractPosting(text, name);
      const bad = new Set(["null", "n/a", "none", "unknown", ""]);
      if (posting.company && bad.has(posting.company.trim().toLowerCase()))
        posting.company = null;

      // A skill can't be both required and preferred: required wins.
      const requiredLower = new Set(
        posting.requiredSkills.map((s) => s.trim().toLowerCase()),
      );
      const before = posting.preferredSkills.length;
      posting.preferredSkills = posting.preferredSkills.filter(
        (s) => !requiredLower.has(s.trim().toLowerCase()),
      );
      if (posting.preferredSkills.length < before) {
        debug("extract", "removed preferred skills duplicated in required", {
          file: name,
          removed: before - posting.preferredSkills.length,
        });
      }

      if (posting.salary) {
        const resolved = resolveCurrency(posting.salary.rawText);
        if (resolved !== posting.salary.currency) {
          debug("extract", "currency overridden by code", {
            file: name,
            model: posting.salary.currency,
            code: resolved,
          });
        }
        posting.salary.currency = resolved;
      }

      const slug = makeSlug(
        `${posting.company ?? ""} ${posting.jobTitle}`,
        hash,
      );

      const extractedAt = new Date().toISOString();

      const storedPosting: StoredPosting = {
        ...posting,
        id: slug,
        sourceFile: name,
        contentHash: hash,
        extractedAt,
        model: MODELS.extract,
      };

      // Validate the complete object before saving.
      const validated = StoredPostingSchema.parse(storedPosting);

      await writeJson(path.join(PATHS.postings, `${slug}.json`), validated);

      // Save the manifest immediately after each successful extraction.
      manifest[hash] = {
        slug,
        sourceFile: name,
        extractedAt,
      };

      await writeJson(PATHS.postingManifest, manifest);

      debug("extract", "saved posting", {
        file: name,
        id: slug,
      });
    } catch (e) {
      warn(`Could not process ${name}: ${(e as Error).message}`);
      continue;
    }
  }

  // 4. Load and validate every stored posting.

  const postingFiles = (await listFiles(PATHS.postings, ".json")).filter(
    (file) => path.basename(file) !== "manifest.json",
  );

  const postings: StoredPosting[] = [];

  for (const file of postingFiles) {
    try {
      const raw = await readJson<unknown>(file);
      const posting = StoredPostingSchema.parse(raw);

      // Re-apply the currency rule to cached postings too, so files extracted
      // before the rule existed (or with a hallucinated currency) get corrected.
      if (posting.salary) {
        const resolved = resolveCurrency(posting.salary.rawText);
        if (resolved !== posting.salary.currency) {
          debug("cache", "currency corrected on cached posting", {
            id: posting.id,
            was: posting.salary.currency,
            now: resolved,
          });
          posting.salary.currency = resolved;
          await writeJson(file, posting); // keep the file on disk honest for the spot-check
        }
      }

      postings.push(posting);
    } catch (e) {
      warn(
        `Skipping invalid stored posting ${path.basename(file)}: ` +
          `${(e as Error).message}`,
      );
    }
  }

  if (postings.length < 2) {
    throw new Error(
      `Market analysis requires at least 2 valid postings. ` +
        `Currently available: ${postings.length}.`,
    );
  }

  info(`Loaded ${postings.length} valid posting(s).`);

  // 5. Send a compact representation to the market analysis model.

  const analysisInput = postings.map((posting) => ({
    id: posting.id,
    jobTitle: posting.jobTitle,
    salary: posting.salary
      ? {
          rawText: posting.salary.rawText,
          currency: posting.salary.currency,
          period: posting.salary.period,
        }
      : null,
    requiredSkills: posting.requiredSkills,
    preferredSkills: posting.preferredSkills,
    experienceLevel: posting.experienceLevel,
    yearsExperience: posting.yearsExperience,
    educationRequirements: posting.educationRequirements,
    responsibilities: posting.responsibilities,
    interviewSignals: posting.interviewSignals,
  }));

  const analysis = await structuredCall({
    schema: MarketAnalysisSchema,
    schemaName: "market_analysis",
    system: MARKET_PROMPT,
    user:
      "Analyze the following job postings:\n\n" +
      JSON.stringify(analysisInput, null, 2),
    scope: "phase1",
    label: "market-analysis",
    model: MODELS.analyze,
  });

  // 6. Validate posting IDs and calculate counts and percentages.

  const validIds = new Set(postings.map((posting) => posting.id));
  const totalPostings = postings.length;
  const salaryStatistics = calculateSalaryStatistics(postings);
  const withSalary = postings.filter(
    (p) => p.salary && (p.salary.min !== null || p.salary.max !== null),
  ).length;
  const usedInStats = salaryStatistics.reduce((n, s) => n + s.postingCount, 0);

  let summary = analysis.summary.trim();
  if (!summary) {
    warn(
      "Market analysis model returned an empty summary; using a placeholder.",
    );
    summary =
      "_The analysis model did not return a summary. See the sections below._";
  }

  const results: FinalMarketAnalysis = {
    generatedAt: new Date().toISOString(),
    totalPostings,

    summary,

    requiredSkills: buildFindings(
      analysis.commonRequiredSkills,
      validIds,
      totalPostings,
    ),

    preferredSkills: buildFindings(
      analysis.commonPreferredSkills,
      validIds,
      totalPostings,
    ),

    experienceLevels: buildFindings(
      analysis.experienceLevels,
      validIds,
      totalPostings,
    ),

    educationRequirements: buildFindings(
      analysis.educationRequirements,
      validIds,
      totalPostings,
    ),

    responsibilityThemes: buildFindings(
      analysis.responsibilityThemes,
      validIds,
      totalPostings,
    ),

    emphasizedCompetencies: buildFindings(
      analysis.emphasizedCompetencies,
      validIds,
      totalPostings,
    ),

    interviewPatterns: buildFindings(
      analysis.interviewPatterns,
      validIds,
      totalPostings,
    ),

    salaryStatistics: salaryStatistics,

    salaryNotes:
      salaryStatistics.length > 1
        ? "Salaries are reported separately by currency and pay period and are not converted."
        : null,

    limitations: [
      `${withSalary} of ${totalPostings} postings state a salary figure; ${usedInStats} also gave a pay period and are included in the statistics. Currency is only labelled when the posting names it explicitly.`,
      // Salary limitations come from code; the model can't see the computed stats.
      ...analysis.limitations.filter((l) => !/salar/i.test(l)),
    ],
  };

  // 7. Save the final analysis and Markdown report.

  const analysisPath = path.join(PATHS.analysis, "market-analysis.json");

  const reportPath = path.join(PATHS.reports, "market-analysis.md");

  await writeJson(analysisPath, results);

  await writeText(reportPath, renderMarketReport(results));

  // 8. Display completion summary.

  info(`Market analysis complete.`);
  info(`Analyzed ${totalPostings} posting(s).`);
  info(`Report: ${reportPath}`);
  info(`Analysis: ${analysisPath}`);
  info(`Phase 1 costs: ${formatSummary("phase1")}`);
}
