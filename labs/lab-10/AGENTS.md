# AGENTS.md — Lab 10: Data URI Library & CLI

## Project Summary
TypeScript library plus CLI for encoding media files/bytes into Data URIs and decoding them back. Behavior is defined by `CONTRACT.md`; it wins over this file.

## Tech Stack
- TypeScript (strict, `NodeNext`, ES2022), Node.js
- Zod for runtime validation of parsed input
- Vitest for tests, `tsx` to run TS scripts
- Pi coding agent powered by an OpenRouter model

## Directory Structure
- `src/` — library modules (`DataURIError`, encode/decode) and CLI entry
- `tests/` — Vitest specs; `tests/fixtures/` — sample media (png, svg, bin)
- `scripts/header.ts` — lab banner printed by `npm test`
- `CONTRACT.md` — authoritative behavioral contract

## Commands
- `npm test` — prints the header, then runs the full Vitest suite
- `npm run typecheck` — `tsc --noEmit` over `src` and `tests`
- `npm run test:watch` — watch mode while iterating

## Conventions
- Write and review tests before implementing; follow Red → Green.
- Stop after the Red phase and report it so the user can verify and commit.
- Never weaken tests to make them pass; fix the implementation instead.
- Propose contract or test corrections before changing either.
- Use `DataURIError` for invalid media data; preserve ordinary I/O errors
  (missing file, existing destination, permissions) unchanged.
- Preserve bytes exactly, including SVG markup; never re-encode or sanitize.
- Never overwrite an existing decode destination; use exclusive creation.
- Use temp directories for generated test files and clean up afterwards.
- Prefer standard-library APIs (`node:fs`, `node:buffer`, `node:path`).
- Add JSDoc to every public function.
- Report only the checks actually run, with their real results.
- Never commit, merge, or push; touch nothing outside this lab directory.
- Relative imports use `.js` extensions; use `import type` for type-only imports.
- The CLI must never print headers or extra output; stdout/stderr are contract-bound.