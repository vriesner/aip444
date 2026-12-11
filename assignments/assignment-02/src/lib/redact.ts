// src/lib/redact.ts

export interface RedactionResult {
  text: string;
  counts: Record<string, number>;
}

export function redactPii(text: string): RedactionResult {
  const counts: Record<string, number> = {};
  let out = text;

  const rules: Array<[name: string, pattern: RegExp, replacement: string]> = [
    // Email addresses.
    ["email", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi, "[EMAIL]"],

    // North American phone numbers.
    [
      "phone",
      /(?<!\w)(?:\+?1[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?!\w)/g,
      "[PHONE]",
    ],

    // LinkedIn and GitHub profile URLs.
    [
      "profileUrl",
      /(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/in|github\.com)\/[^\s,;]+/gi,
      "[PROFILE_URL]",
    ],

    // Canadian postal codes.
    [
      "postalCode",
      /\b[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi,
      "[POSTAL_CODE]",
    ],

    // Street addresses.
    [
      "streetAddress",
      /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s+){0,5}(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?|Drive|Dr\.?|Court|Ct\.?|Crescent|Cres\.?|Lane|Ln\.?|Way|Place|Pl\.?|Terrace|Trail|Highway|Hwy\.?)\b(?:\s+(?:N|S|E|W|NE|NW|SE|SW))?(?:,?\s*(?:Unit|Apt|Suite|#)\s*[A-Za-z0-9-]+)?/gi,
      "[ADDRESS]",
    ],
  ];

  for (const [name, pattern, replacement] of rules) {
    out = out.replace(pattern, () => {
      counts[name] = (counts[name] ?? 0) + 1;
      return replacement;
    });
  }

  // Personal terms from .env, e.g. REDACT_TERMS=Victoria Friesner,Friesner,vriesner
  // Runs AFTER the email rule so "vfriesner@..." is already gone.
  const terms = (process.env.REDACT_TERMS ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length); // longest first

  for (const term of terms) {
    const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
    out = out.replace(re, () => {
      counts.name = (counts.name ?? 0) + 1;
      return "[NAME]";
    });
  }

  return { text: out, counts };
}
