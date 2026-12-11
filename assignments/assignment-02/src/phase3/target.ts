// src/phase3/target.ts
// `target <posting.pdf>`: reuse Phase 1 extraction into data/targets/<slug>.json
// (kept separate from the market postings), then run or reuse company research.

import path from "node:path";
import {
  ensureDir,
  fileExists,
  listFiles,
  makeSlug,
  PATHS,
  readJson,
  sha256,
  writeJson,
} from "../lib/files.js";
import { MODELS } from "../lib/llm.js";
import { debug, info, warn } from "../lib/log.js";
import { extractPdfText, readFileBytes } from "../lib/pdf.js";
import {
  StoredResearchSchema,
  TargetSchema,
  type StoredResearch,
  type Target,
} from "../lib/interviewSchemas.js";
import { processPostingText } from "../phase1/processPosting.js";
import { formatSummary } from "../lib/cost.js";
import { runResearch } from "./research.js";

export const targetPath = (slug: string) => path.join(PATHS.targets, `${slug}.json`);
export const researchPath = (slug: string) =>
  path.join(PATHS.targets, `${slug}.research.json`);

export async function loadTarget(slug: string): Promise<Target> {
  const p = targetPath(slug);
  if (!(await fileExists(p))) {
    throw new Error(`Target "${slug}" not found. Run: target <posting.pdf>`);
  }
  return TargetSchema.parse(await readJson<unknown>(p));
}

/** Cached research, or null if it's missing or unreadable. */
export async function loadResearch(slug: string): Promise<StoredResearch | null> {
  const p = researchPath(slug);
  if (!(await fileExists(p))) return null;
  const parsed = StoredResearchSchema.safeParse(await readJson<unknown>(p));
  if (!parsed.success) {
    warn(`Ignoring invalid research file ${path.basename(p)}.`);
    return null;
  }
  return parsed.data;
}

async function findTargetByHash(hash: string): Promise<Target | null> {
  const files = (await listFiles(PATHS.targets, ".json")).filter(
    (f) => !f.endsWith(".research.json"),
  );
  for (const f of files) {
    const parsed = TargetSchema.safeParse(await readJson<unknown>(f).catch(() => null));
    if (parsed.success && parsed.data.contentHash === hash) return parsed.data;
  }
  return null;
}

export async function runTarget(
  pdfArg: string,
  opts: { refreshResearch?: boolean },
): Promise<void> {
  await ensureDir(PATHS.targets);

  const file = path.resolve(pdfArg);
  const name = path.basename(file);
  if (!(await fileExists(file))) throw new Error(`Target PDF not found: ${file}`);

  if (path.dirname(file) === path.resolve(PATHS.inputPostings)) {
    warn(
      "This PDF is in input/postings. Targets should be new postings kept " +
        "separate from the market-analysis set (e.g. input/targets/).",
    );
  }

  // 1. Extraction, cached by content hash.
  const bytes = await readFileBytes(file);
  const hash = sha256(bytes);
  let target = await findTargetByHash(hash);

  if (target) {
    info(`Skipped extraction (already extracted): ${name} -> ${target.id}`);
    debug("cache", "target reused", { slug: target.id });
  } else {
    info(`Extracting target: ${name}`);
    const text = await extractPdfText(bytes, name);
    const posting = await processPostingText(text, name);
    const slug = makeSlug(`${posting.company ?? ""} ${posting.jobTitle}`, hash);

    target = TargetSchema.parse({
      ...posting,
      id: slug,
      sourceFile: name,
      contentHash: hash,
      extractedAt: new Date().toISOString(),
      model: MODELS.extract,
      postingText: text,
    });
    await writeJson(targetPath(slug), target);
    info(`Saved ${targetPath(slug)}`);
  }

  // 2. Research, cached. Re-run only if missing, not complete, or --refresh-research.
  const cached = await loadResearch(target.id);
  if (cached && cached.status === "complete" && !opts.refreshResearch) {
    info(`Skipped research (cached, ${cached.findings.length} findings).`);
    debug("cache", "research reused", { slug: target.id, status: cached.status });
  } else {
    if (cached) {
      info(
        opts.refreshResearch
          ? "Refreshing research (--refresh-research)."
          : `Previous research was ${cached.status}; trying again.`,
      );
    }
    info(`Researching ${target.company ?? "company (name not stated)"}...`);
    const research = await runResearch(target);
    await writeJson(researchPath(target.id), research);

    const note = research.statusReason ? ` (${research.statusReason})` : "";
    const say = research.status === "complete" ? info : warn;
    say(
      `Research ${research.status}${note}: ${research.findings.length} findings, ` +
        `${research.sources.length} sources, ${research.searches.length} searches.`,
    );
    if (research.status !== "complete") {
      info("Interviews can still run; they will use the posting and available research.");
    }
    info(`Saved ${researchPath(target.id)}`);
  }

  info(`Target costs: ${formatSummary("phase")}`);
  info(`\nNext: interview --target ${target.id}`);
}
