// src/lib/log.ts

export type LogCategory =
  | "cache" | "extract" | "llm" | "research" | "interview" | "grade" | "general";

let debugOn = process.argv.includes("--debug") || process.env.DEBUG === "1";

export const setDebug = (on: boolean) => { debugOn = on; };
export const isDebug = () => debugOn;

/** Strip API keys from anything we print. */
function redact(s: string): string {
  let out = s;
  for (const name of ["OPENROUTER_API_KEY", "TAVILY_API_KEY"]) {
    const v = process.env[name];
    if (v) out = out.split(v).join("***");
  }
  return out.replace(/\b(sk-|tvly-)[A-Za-z0-9_-]{8,}/g, "***");
}

/** Debug output goes to stderr and only when --debug / DEBUG=1.
 *  Pass small metadata only (counts, ids, status), never resume/posting text. */
export function debug(cat: LogCategory, msg: string, data?: Record<string, unknown>) {
  if (!debugOn) return;
  const extra = data ? " " + JSON.stringify(data) : "";
  console.error(redact(`[debug:${cat}] ${msg}${extra}`));
}

/** Normal user-facing progress (stdout). */
export const info = (msg: string) => console.log(redact(msg));
export const warn = (msg: string) => console.error(redact(`[warn] ${msg}`));
export const error = (msg: string) => console.error(redact(`[error] ${msg}`));