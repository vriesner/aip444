// src/lib/files.ts

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export const ROOT = process.cwd(); // run commands from assignment-02/

export const PATHS = {
  inputPostings: path.join(ROOT, "input", "postings"),
  inputResume: path.join(ROOT, "input", "resume.pdf"),
  inputTargets: path.join(ROOT, "input", "targets"),
  postings: path.join(ROOT, "data", "postings"),
  postingManifest: path.join(ROOT, "data", "postings", "manifest.json"),
  profile: path.join(ROOT, "data", "profile"),
  analysis: path.join(ROOT, "data", "analysis"),
  targets: path.join(ROOT, "data", "targets"),
  interviews: path.join(ROOT, "data", "interviews"),
  costLog: path.join(ROOT, "data", "costs.jsonl"),
  reports: path.join(ROOT, "reports"),
  interviewReports: path.join(ROOT, "reports", "interviews"),
} as const;

export function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

/** "Acme Corp — Sr. Backend Dev!" -> "acme-corp-sr-backend-dev" */
export function slugify(text: string, maxLen = 60): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "") || "untitled";
}

/** Slug + short hash suffix so two similar postings never collide. */
export const makeSlug = (text: string, hash: string) => `${slugify(text, 50)}-${hash.slice(0, 6)}`;

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function fileExists(p: string): Promise<boolean> {
  try { await fs.access(p); return true; } catch { return false; }
}

export async function readJson<T = unknown>(p: string): Promise<T> {
  let raw: string;
  try {
    raw = await fs.readFile(p, "utf8");
  } catch (e) {
    throw new Error(`Cannot read ${p}: ${(e as Error).message}`);
  }
  try {
    return JSON.parse(raw) as T;
  } catch (e) {
    throw new Error(`Invalid JSON in ${p}: ${(e as Error).message}`);
  }
}

/** Write via temp file + rename so a crash never leaves a half-written JSON file. */
export async function writeJson(p: string, data: unknown): Promise<void> {
  await ensureDir(path.dirname(p));
  const tmp = `${p}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  await fs.rename(tmp, p);
}

export async function writeText(p: string, text: string): Promise<void> {
  await ensureDir(path.dirname(p));
  await fs.writeFile(p, text, "utf8");
}

/** Append one JSON line immediately (used for the real-time transcript). */
export async function appendJsonl(p: string, record: unknown): Promise<void> {
  await ensureDir(path.dirname(p));
  await fs.appendFile(p, JSON.stringify(record) + "\n", "utf8");
}

/** List files in a dir with a given extension, sorted. Returns [] if dir is missing. */
export async function listFiles(dir: string, ext: string): Promise<string[]> {
  try {
    const names = await fs.readdir(dir);
    return names
      .filter((n) => n.toLowerCase().endsWith(ext.toLowerCase()))
      .sort()
      .map((n) => path.join(dir, n));
  } catch {
    return [];
  }
}