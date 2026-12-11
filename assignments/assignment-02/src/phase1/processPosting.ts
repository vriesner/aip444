// src/phase1/processPosting.ts
// The Phase 1 extraction step (PDF text -> validated, normalized Posting),
// shared by analyze-market and the Phase 3 target command.

import { debug } from "../lib/log.js";
import type { Posting } from "../lib/schemas.js";
import { extractPosting } from "./extractPosting.js";

/** Currency is only trusted if the salary text itself names it. */
export function resolveCurrency(rawText: string): string | null {
  const t = rawText.toUpperCase();
  if (/\bCAD\b|\bCA\$|\bC\$|CANADIAN/.test(t)) return "CAD";
  if (/\bUSD\b|\bUS\$|\bU\.S\.|US DOLLAR/.test(t)) return "USD";
  return null;
}

/** Code-side clean-up applied after every posting extraction. */
export function normalizePosting(posting: Posting, fileName: string): Posting {
  const bad = new Set(["null", "n/a", "none", "unknown", ""]);
  if (posting.company && bad.has(posting.company.trim().toLowerCase())) {
    posting.company = null;
  }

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
      file: fileName,
      removed: before - posting.preferredSkills.length,
    });
  }

  if (posting.salary) {
    const resolved = resolveCurrency(posting.salary.rawText);
    if (resolved !== posting.salary.currency) {
      debug("extract", "currency overridden by code", {
        file: fileName,
        model: posting.salary.currency,
        code: resolved,
      });
    }
    posting.salary.currency = resolved;
  }

  return posting;
}

/** Extract + normalize one posting from already-extracted PDF text. */
export async function processPostingText(
  text: string,
  fileName: string,
): Promise<Posting> {
  return normalizePosting(await extractPosting(text, fileName), fileName);
}
