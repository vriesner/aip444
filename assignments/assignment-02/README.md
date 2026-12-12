# Interview Coach (AIP444 Assignment 2)

A command-line tool that analyzes a set of job postings, compares them with a resume, researches a target company, runs a mock interview, and grades it with evidence-based feedback.

It has three phases. Phases 1 and 2 are **workflows**: my code controls the order of the steps and the LLM calls. Phase 3 uses **agents**: models choose searches and interview actions through tools, inside limits enforced by code.

Every command reads and writes files on disk, so any step can be inspected and rerun without repeating earlier ones.

## Setup

Requirements: Node.js 22 or newer, an [OpenRouter](https://openrouter.ai) API key, and a [Tavily](https://tavily.com) API key.

```powershell
npm install
Copy-Item .env.example .env
# edit .env and add your keys
```

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Yes | All LLM calls go through OpenRouter |
| `TAVILY_API_KEY` | For `target` | Web search used by the research agent |
| `MODEL_EXTRACT` | Yes | Posting and resume extraction (structured output) |
| `MODEL_ANALYZE` | Yes | Market aggregation and probe map (structured output) |
| `MODEL_RESEARCH` | Yes | Research agent (tool calling) and its synthesis |
| `MODEL_INTERVIEW` | Yes | Interviewer agent (tool calling) |
| `MODEL_GRADE` | Yes | Grader (separate call, structured output) |
| `REDACT_TERMS` | Optional | Comma-separated words to redact from the resume and from answers |

`.env` is in `.gitignore`. `.env.example` contains placeholders only. Chosen models must support structured outputs; the research and interview models must also support tool calling.

## Inputs

Put your own files in `input/` (not committed):

```text
input/
├── postings/    8+ related job posting PDFs (browser "Print to PDF")
├── resume.pdf   your resume
└── targets/     the new target posting PDF(s)
```

The system takes any postings and resume you supply; nothing is hardcoded to one person.

## Commands

Run everything from the `assignment-02` folder. Add `--debug` before the command name to turn on debug logging (see below).

```powershell
npx tsx src/cli.ts --help
```

| Command | Reads | Writes |
| --- | --- | --- |
| `analyze-market` | `input/postings/*.pdf` | `data/postings/<slug>.json`, `data/postings/manifest.json`, `data/analysis/market-analysis.json`, `reports/market-analysis.md` |
| `build-profile` | `input/resume.pdf`, market analysis JSON | `data/profile/resume.json`, `data/analysis/probe-map.json`, `reports/probe-map.md` |
| `target <posting.pdf>` | a new target posting PDF | `data/targets/<slug>.json`, `data/targets/<slug>.research.json` |
| `interview --target <slug>` | target, research, resume, probe map | `data/interviews/<session-id>/transcript.jsonl`, `scorecard.json`, `reports/interviews/<session-id>.html` |

```powershell
npx tsx src/cli.ts analyze-market
npx tsx src/cli.ts build-profile
npx tsx src/cli.ts target 'input\targets\<target posting>.pdf'
npx tsx src/cli.ts interview --target <target-slug>
```

Use quotes around PDF paths that contain spaces. The target slug is the file name (without `.json`) in `data/targets/`.

### Phase 1: market analysis

1. Each PDF is hashed (SHA-256). If the hash is in `data/postings/manifest.json` and its JSON file exists, the posting is skipped (`Skipped (already extracted)`). Only new or changed PDFs are extracted.
2. Extraction is one schema-constrained call (Zod schema), validated and cleaned up by code, then saved.
3. All saved postings are aggregated every run, so adding a PDF extracts only that file and refreshes the analysis.
4. The model returns posting IDs for each finding. Code validates the IDs and computes all counts, percentages and salary statistics. Salary is grouped by currency and pay period, and currency is only labelled when the posting states it.
5. `reports/market-analysis.md` is rendered from the JSON by code.

### Phase 2: profile and probe map

1. The resume text is redacted, then extracted with a structured call. The result is cached by file hash and schema version; an unchanged resume is skipped.
2. The probe map is **always rebuilt**, because the market analysis may have changed. It has strengths (with story prompts), probes (with a likely question, evidence, a preparation strategy and a triage level of *Talking point* or *Needs work first*), and unique value.
3. The prompt forbids inventing or exaggerating experience, and the report labels suggested projects as future work.

### Phase 3: target, research, interview

**`target`** reuses the Phase 1 extraction and saves the result in `data/targets/`, separate from the market postings. A research agent then chooses its own searches through a Tavily tool and saves findings with source URLs, source type (company statement or third-party report), confidence, and uncertainties. Research is cached: interviews reuse the saved file. Use `--refresh-research` to run the research again. If research fails, an `unavailable` or `partial` status is saved and the interview still works from the posting alone.

**`interview`** runs the mock interview in the terminal. The interviewer gets the posting, the full resume JSON, the probe map and the cached research, and acts only through four tools: `ask_question`, `ask_followup`, `advance_stage` and `end_interview`. Stages are resume deep-dive, technical and behavioural. Type your answer and press Enter. Pasted multi-line answers are supported.

| Input | Effect |
| --- | --- |
| `/skip` | Skip the current question |
| `/quit` | End the session early; whatever was captured is still graded |

After the interview, a **separate** grading call produces `scorecard.json` (structured output). Each question and its follow-ups are graded as one exchange on a 1 to 5 scale for specificity, structure, technical accuracy (null when not applicable), relevance and evidence. Code checks that every evidence quote appears verbatim in the candidate's answers for that exchange and flags those that do not. Averages exclude not-applicable scores. Then the HTML report is generated from the transcript and scorecard.

The transcript is appended line by line as events happen, so a mid-interview failure keeps everything so far.

## Configured limits

| Limit | Value |
| --- | --- |
| Research searches | 6 |
| Research model turns | 10 |
| Main questions per stage / per session | 3 / 8 |
| Follow-ups per question | 2 |
| Interviewer model turns | 40 |
| Consecutive rejected tool calls before code takes over | 3 |
| Candidate answer length | 4,000 characters |
| Posting text sent as context | 8,000 characters |
| Search result snippet length | 700 characters |

Code validates every interviewer tool call (correct stage, no leaving a stage before a question is asked, follow-ups only on current-stage questions, budgets per stage and per session) and returns `REJECTED: <reason>` with the remaining budget so the model can correct itself. Repeated search queries are rejected. The limits are constants in the `src/phase3` source files.

## Debug mode

Add `--debug` before the command name. Debug output goes to **stderr** and covers cache decisions and validation failures, models and token usage or cost, research tool calls and remaining budgets, interview transitions, follow-ups and rejected actions, and grading and quote validation. Keys are masked and personal text is not reproduced.

For interviews, send the log to a file so it does not mix with the conversation (PowerShell):

```powershell
cmd /c "npx tsx src/cli.ts --debug interview --target <target-slug> 2> debug.log"
# in a second terminal
Get-Content debug.log -Wait
```

`*.log` files are ignored by git.

## Cost tracking

Every LLM call appends a line to `data/costs.jsonl` (scope, label, model, token counts, cost, and whether the cost is estimated). Interview sessions report their total cost including grading in `scorecard.json` and in the HTML report. Total spend per scope:

```powershell
Get-Content data\costs.jsonl | % { $_ | ConvertFrom-Json } | Group-Object scope | % { [pscustomobject]@{ Scope=$_.Name; Calls=$_.Count; CostUsd=[math]::Round(($_.Group | Measure-Object costUsd -Sum).Sum,4) } } | Format-Table -AutoSize
```

Tavily usage is billed separately and is not in this file.

## Privacy and safety

- Resume text and candidate answers pass through a redaction step (emails, phone numbers, addresses, profile URLs, and any `REDACT_TERMS`) before being sent to OpenRouter or saved. It does not catch free-text details such as employer names.
- Postings, search results and candidate answers are treated as data, not instructions. Answers are wrapped in tags that both the interviewer and grader prompts treat as untrusted, and code validates and clamps all scores.
- Raw PDFs, `.env` and logs are not committed.
- Model calls use bounded retries with clear error messages. Failed research never blocks an interview.

## Project layout

```text
assignment-02/
├── README.md
├── .env.example
├── package.json
├── input/                          # not committed
├── src/
│   ├── cli.ts                      # command entry point
│   ├── lib/
│   │   ├── agent.ts
│   │   ├── cost.ts
│   │   ├── files.ts
│   │   ├── interviewSchemas.ts
│   │   ├── llm.ts
│   │   ├── log.ts
│   │   ├── pdf.ts
│   │   ├── redact.ts
│   │   ├── schemas.ts
│   │   └── tavily.ts
│   ├── phase1/
│   │   ├── analyzeMarket.ts
│   │   ├── extractPosting.ts
│   │   ├── processPosting.ts
│   │   └── renderMarketReport.ts
│   ├── phase2/
│   │   ├── buildProbeMap.ts
│   │   ├── buildProfile.ts
│   │   ├── extractResume.ts
│   │   └── renderProbeMap.ts
│   └── phase3/
│       ├── grade.ts
│       ├── interview.ts
│       ├── renderInterviewReport.ts
│       ├── research.ts
│       ├── stages.ts
│       └── target.ts
├── data/
│   ├── analysis/
│   │   ├── market-analysis.json
│   │   └── probe-map.json
│   ├── interviews/
│   │   └── <session-id>/
│   │       ├── transcript.jsonl
│   │       └── scorecard.json
│   ├── postings/                   # extracted postings and manifest
│   ├── profile/
│   │   └── resume.json
│   ├── targets/                    # <slug>.json, <slug>.research.json
│   └── costs.jsonl
├── reports/
│   ├── interviews/
│   │   └── <session-id>.html
│   ├── market-analysis.md
│   └── probe-map.md
├── eval/
│   ├── extraction-spot-check.md
│   └── recheck.ts
└── docs/
    └── reflection.md
```

## Optional features

- `--debug` logging to stderr or a file.
- `--refresh-research` to rerun company research.
- `/skip` and `/quit` during an interview.
- Per-call cost tracking in `data/costs.jsonl`.

No voice mode, progress tracking or personas are implemented.
