// src/phase2/buildProfile.ts

import path from "node:path";

import { formatSummary } from "../lib/cost.js";
import {
  ensureDir,
  fileExists,
  PATHS,
  readJson,
  sha256,
  writeJson,
  writeText,
} from "../lib/files.js";

import { MODELS } from "../lib/llm.js";
import { debug, info, warn } from "../lib/log.js";
import { extractPdfText, readFileBytes } from "../lib/pdf.js";
import { redactPii } from "../lib/redact.js";

import {
  RESUME_SCHEMA_VERSION,
  StoredResumeSchema,
  type FinalMarketAnalysis,
  type StoredResume,
} from "../lib/schemas.js";

import { buildProbeMap } from "./buildProbeMap.js";
import { extractResume } from "./extractResume.js";
import { renderProbeMap } from "./renderProbeMap.js";

const RESUME_JSON = path.join(PATHS.profile, "resume.json");
const MARKET_JSON = path.join(PATHS.analysis, "market-analysis.json");
const PROBE_JSON = path.join(PATHS.analysis, "probe-map.json");
const PROBE_MD = path.join(PATHS.reports, "probe-map.md");

export async function buildProfile(): Promise<void> {
  // 1. Prepare directories.
  await Promise.all([
    ensureDir(PATHS.profile),
    ensureDir(PATHS.analysis),
    ensureDir(PATHS.reports),
  ]);

  // 2. Validate required input files.
  if (!(await fileExists(PATHS.inputResume))) {
    throw new Error(`Resume PDF not found: ${PATHS.inputResume}`);
  }

  if (!(await fileExists(MARKET_JSON))) {
    throw new Error("Market analysis not found. Run analyze-market first.");
  }

  // 3. Hash the resume PDF.
  const bytes = await readFileBytes(PATHS.inputResume);
  const hash = sha256(bytes);

  let resume: StoredResume | null = null;

  // 4. Attempt to reuse a previously extracted resume.
  if (await fileExists(RESUME_JSON)) {
    try {
      const saved = await readJson<unknown>(RESUME_JSON);
      const parsed = StoredResumeSchema.safeParse(saved);

      if (!parsed.success) {
        throw new Error("Saved resume does not match StoredResumeSchema.");
      }

      if (
        parsed.data.contentHash === hash &&
        parsed.data.schemaVersion === RESUME_SCHEMA_VERSION
      ) {
        resume = parsed.data;

        info("Skipped resume extraction (unchanged).");
        debug("cache", "reused saved resume", {
          contentHash: hash,
        });
      }
    } catch (e) {
      warn(
        `Could not reuse saved resume; extracting again: ${
          (e as Error).message
        }`,
      );
    }
  }

  // 5. Extract, redact, and save if the resume changed.
  if (!resume) {
    info("Extracting resume...");

    const rawText = await extractPdfText(bytes, "resume.pdf");

    // Redact personal information BEFORE sending text to OpenRouter.
    const { text, counts } = redactPii(rawText);

    debug("extract", "redacted resume text", counts);

    // Only sanitized text is passed to the LLM.
    const extracted = await extractResume(text);

    const stored = StoredResumeSchema.parse({
      ...extracted,
      sourceFile: path.basename(PATHS.inputResume),
      contentHash: hash,
      extractedAt: new Date().toISOString(),
      model: MODELS.extract,
      schemaVersion: RESUME_SCHEMA_VERSION,
      redactions: counts,
    });

    await writeJson(RESUME_JSON, stored);

    resume = stored;

    info("Resume extracted and saved.");
  }

  // 6. Load market analysis.
  const market = await readJson<FinalMarketAnalysis>(MARKET_JSON);

  if (
    !market.generatedAt ||
    !Number.isFinite(market.totalPostings) ||
    market.totalPostings < 1 ||
    !Array.isArray(market.requiredSkills) ||
    !Array.isArray(market.preferredSkills)
  ) {
    throw new Error(
      "Market analysis is invalid or incomplete. Run analyze-market again.",
    );
  }

  // 7. Always rebuild the probe map because market analysis may have changed.
  info("Building probe map...");

  const probeMap = await buildProbeMap(resume, market);

  await writeJson(PROBE_JSON, probeMap);
  await writeText(PROBE_MD, renderProbeMap(probeMap));

  // 8. Completion summary.
  info("Profile and probe map complete.");

  info(`Resume: ${RESUME_JSON}`);
  info(`Probe map: ${PROBE_JSON}`);
  info(`Report: ${PROBE_MD}`);

  info(`Phase 2 costs: ${formatSummary("phase2")}`);
}
