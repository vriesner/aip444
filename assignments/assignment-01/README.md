# AIP444 Assignment 01 — AI Code Review CLI

## Overview

This project is a command-line code review tool built with TypeScript. It uses OpenRouter-hosted language models to identify potential security and maintainability issues, then combines their findings into a single HTML report.

## Features

- **Git Mode:** Reviews staged Git changes.
- **File Mode:** Reviews a specified source file using `--file`.
- **Specialized reviewers:** Runs a Security Auditor and a Maintainability Critic in parallel.
- **Tool calling:** Uses `ripgrep` to search project files and `read_file` to inspect source code.
- **Judge:** Consolidates findings, removes duplicates, and generates an HTML report.
- **Debug mode:** Displays tool calls, intermediate findings, and token usage and cost information.

## Requirements

- Node.js and npm
- TypeScript and `tsx`
- An OpenRouter API key configured as `OPENROUTER_API_KEY` in the project's `.env` file

## Usage

Run commands from the assignment directory.

Review staged Git changes:

```powershell
npx tsx review.ts
```

Review a specific file:

```powershell
npx tsx review.ts --file bad_code.ts
```

Enable debug output:

```powershell
npx tsx review.ts --debug --file bad_code.ts
```

Specify an output report:

```powershell
npx tsx review.ts --file bad_code.ts --output report.html
```

Display available options:

```powershell
npx tsx review.ts --help
```

## Output

The tool generates an HTML report containing categorized findings, severity levels, source locations, suggested fixes, and a consolidated review verdict.