// eval/recheck.ts
// Re-extracts ONE saved posting with the current prompt and compares it to the
// saved JSON, field by field. Dry run by default; --write saves the new version.
//
// Usage (from assignment-02/):
//   npx tsx eval/recheck.ts <posting-slug>
//   npx tsx eval/recheck.ts <posting-slug> --write

import path from "node:path";
import { PATHS, readJson, writeJson } from "../src/lib/files.js";
import { MODELS } from "../src/lib/llm.js";
import { extractPdfText, readFileBytes } from "../src/lib/pdf.js";
import { StoredPostingSchema } from "../src/lib/schemas.js";
import { processPostingText } from "../src/phase1/processPosting.js";

async function main(): Promise<void> {
  const slug = process.argv[2];
  const write = process.argv.includes("--write");
  if (!slug || slug.startsWith("--")) {
    console.error("Usage: npx tsx eval/recheck.ts <posting-slug> [--write]");
    process.exit(1);
  }

  const file = path.join(PATHS.postings, `${slug}.json`);
  const saved = StoredPostingSchema.parse(await readJson<unknown>(file));

  const pdf = path.join(PATHS.inputPostings, saved.sourceFile);
  const text = await extractPdfText(await readFileBytes(pdf), saved.sourceFile);
  const fresh = await processPostingText(text, saved.sourceFile);

  let changed = 0;
  for (const key of Object.keys(fresh) as (keyof typeof fresh)[]) {
    const before = JSON.stringify(saved[key]);
    const after = JSON.stringify(fresh[key]);
    if (before !== after) {
      changed++;
      console.log(`\n${key}\n  before: ${before}\n  after:  ${after}`);
    }
  }
  if (changed === 0) console.log("No fields changed.");

  if (!write) {
    console.log("\nDry run: nothing saved. Add --write to save the new extraction.");
    return;
  }

  // Keep id, source file and content hash, so the manifest entry stays valid.
  const updated = StoredPostingSchema.parse({
    ...fresh,
    id: saved.id,
    sourceFile: saved.sourceFile,
    contentHash: saved.contentHash,
    extractedAt: new Date().toISOString(),
    model: MODELS.extract,
  });
  await writeJson(file, updated);
  console.log(`\nSaved ${file}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});