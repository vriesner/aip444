# Extraction Spot-Check

**Date checked:** 11-12-2026
**Method:** manual comparison of the saved JSON in `data/postings/` against the original PDF
**Extraction model:** `openai/gpt-4o-mini` (from the `model` field in both JSON files)

## Postings checked

| | Posting identifier (slug) | Source PDF | Why chosen |
| --- | --- | --- | --- |
| A | `clarke-north-america-analyst-information-technolog-043a9c` | ca.indeed.com-Analyst Information Technology - Concord ON.pdf | Long requirements and "additional assets" lists, an explicit salary, and a lot of soft-skill language |
| B | `wolf-advanced-technology-jr-software-engineer-new-7dc9f0` | ca.indeed.com-Jr Software Engineer New Grad - Aurora ON L4G 7A9.pdf | Different style (marketing-heavy, new-grad role), a salary range with no pay period, and hiring/eligibility text that is easy to misread |

**Legend**

- **Correct**: matches the PDF. A field the PDF does not state, saved as `null` or `[]`, is also Correct.
- **Missing**: the PDF states it, but the JSON has `null` or `[]` or leaves part of it out.
- **Incorrect**: the JSON has a value that is wrong, or that the PDF does not support.

## Posting A: `clarke-north-america-analyst-information-technolog-043a9c`

| Field | Verdict | Notes |
| --- | --- | --- |
| jobTitle | Correct | "Analyst, Information Technology" |
| company | Correct | "Clarke North America" |
| location | Correct | "Concord, ON". The street address is not kept, which is fine. |
| remoteStatus | Correct | `onsite`. The PDF says "Work Location: In person". |
| requiredSkills | Missing | Languages, Git, APIs, relational databases, SQL and AI development tools are all captured. Left out: "familiarity with a frontend framework" and the stated soft skills under "What you bring" (analytical approach, clear communication, attention to detail, openness to feedback). |
| preferredSkills | Missing | Captured: C#/.NET, SQL Server, Azure, Power Platform, Power BI, automated testing, CI/CD, application monitoring, and the transportation/logistics/operational systems line. Left out: deployment workflows, Microsoft 365 integrations, pull requests / code reviews / merge-conflict resolution, reporting solutions and workflow automation, improving data quality, and production-application experience. |
| experienceLevel | Correct | `not_stated`. The PDF welcomes "different experience levels" without naming one. |
| yearsExperience | Correct | `null`. The PDF says there is "no fixed minimum number of years", which `null` does not record, but no years figure is stated. |
| educationRequirements | Correct | `null`. No education requirement appears in the PDF. |
| salary.min / salary.max | Correct | 58000 / 72000 |
| salary.currency | Correct | `null`. The PDF only shows a bare `$`, and the currency rule requires the text to name CAD or USD. |
| salary.period | Correct | `year` ("a year" / "per year" is stated) |
| salary.rawText | Correct | "$58,000–$72,000 a year" |
| responsibilities | Correct | All 12 "What you'll do" bullets are present with their wording preserved. |
| interviewSignals.processDescription | Correct | `null`. The "Application details" section asks for an example of work done with AI tools, but it describes the application, not an interview process. It is a borderline signal. |
| interviewSignals.technicalAssessments | Correct | `[]`. None are mentioned. |
| interviewSignals.competenciesAndValues | Missing | `[]`, but the PDF has clear competency language: "analytical mindset", "sound technical judgment", "initiative", "ability to learn", "openness to feedback", "attention to detail". |

## Posting B: `wolf-advanced-technology-jr-software-engineer-new-7dc9f0`

| Field | Verdict | Notes |
| --- | --- | --- |
| jobTitle | Correct | "Jr. Software Engineer (New Grad)" |
| company | Correct | "Wolf Advanced Technology" |
| location | Correct | "Aurora, Ontario" |
| remoteStatus | **Incorrect** | Saved as `not_stated`. The PDF says "Flexible Work Model: Balance in-office collaboration with time at home", which describes a hybrid arrangement. Should be `hybrid`. |
| requiredSkills | Missing | C, C++, C#, .NET 8, Linux, Windows and GitHub are captured. Left out: the "You have exposure to AI concepts such as inference or agent development" skills (they were filed as preferred, see below) and the stated soft skills (detail-oriented, highly organized, effective communicator). |
| preferredSkills | **Incorrect** (debatable) | Contains "AI concepts", "inference" and "agent development". The PDF states these as "You have exposure to…", and only the electronics background is marked "ideally". The AI items are more likely required than preferred. |
| experienceLevel | Correct | `entry`. The posting says "Junior" and "recent graduate"/"New Grad", and `junior` would also be defensible. |
| yearsExperience | Correct | `null` |
| educationRequirements | Correct | "recent graduate in Software Engineering, Computer Science, or a related field with a focus on AI" |
| salary.min / salary.max | Correct | 70000 / 80000 |
| salary.currency | Correct | `null`. Bare `$` only. |
| salary.period | **Incorrect** | Saved as `year`. The PDF says "Salary: $70,000 - 80,000 | One Year Contract" and never states a pay period. The model most likely inferred it, and the prompt says to use `null` when the period can't be determined. |
| salary.rawText | Correct | "$70,000 - 80,000" |
| responsibilities | Correct | All 12 bullets under "in this exciting role you will" are present. |
| interviewSignals.processDescription | **Incorrect** | The saved text is the citizenship/permanent-residency documentation and police-check requirement. That is an eligibility condition, not an interview process. The PDF's one real evaluation statement was missed: "we use automated tools, including artificial intelligence, to support parts of our recruitment and selection process… to screen or assess applications." |
| interviewSignals.technicalAssessments | Correct | `[]`. None are mentioned. |
| interviewSignals.competenciesAndValues | Missing | `[]`, but the PDF has "detail-oriented", "highly organized", "effective communicator", "strong initiative", "ownership… with minimal oversight", "eager to learn and adapt", "collaborative team player", and "collaboration-first" culture language. |

## Summary of findings

- Fields checked: 34 (17 per posting). **Correct: 25. Missing: 5. Incorrect: 4.**
- **What is reliable:** identity fields (title, company, location), salary amounts and raw text, education, and the responsibilities lists were all accurate. Nothing was invented in the lists.
- **Main pattern 1: soft skills and competencies are dropped.** Both postings have clear competency language, but `competenciesAndValues` was `[]` for both and the soft skills were left out of `requiredSkills`. This matters downstream: the market report's "Emphasized Competencies" section came out empty, and "attention to detail" is counted as required in only 2 of 8 postings even though both of these postings state it, so that count is probably an undercount.
- **Main pattern 2: values the PDF does not state are filled in.** The pay period (`year`) in Posting B and the "interview process" in Posting B were produced from text that doesn't say that.
- **Main pattern 3: an explicit hybrid arrangement was missed** because the posting says "Flexible Work Model" rather than the word "hybrid".

## Change made and re-check

**Finding that prompted the change:** Posting B's `remoteStatus` was `not_stated`, but the PDF explicitly describes a mix of office and home work ("Balance in-office collaboration with time at home").

**Why this finding:** it is a clear error with a narrow fix that is easy to verify. It also does not invalidate other results: `remoteStatus` is not part of the data sent to the market-analysis call, so the committed market analysis, probe map and interview sessions stay consistent. The soft-skill and interview-signal problems are larger, but fixing them properly means re-extracting all eight postings and regenerating everything downstream, so I record them above as known limitations instead.

**Change:** in the `WORK ARRANGEMENT` section of `EXTRACT_PROMPT` in `src/phase1/extractPosting.ts`, the line

```
- Use "hybrid" only when a hybrid arrangement is explicitly stated.
```

was replaced with:

```
- Use "hybrid" when the posting explicitly describes a mix of in-office and
  remote or at-home work (for example "balance in-office collaboration with
  time at home"), even if the word "hybrid" is not used.
- A statement such as "flexible" that does not say where the work happens
  is not enough; use "not_stated".
```

The second rule keeps the change from turning every "flexible" posting into `hybrid`.

**Re-check:** I re-extracted the same posting with `npx tsx eval/recheck.ts wolf-advanced-technology-jr-software-engineer-new-7dc9f0`, which compares every field against the saved version.

| Field | Before | After |
| --- | --- | --- |
| remoteStatus | `not_stated` | `not_stated` (unchanged; the diff did not list this field) |
| requiredSkills | C, C++, C#, .NET 8, Linux, Windows, GitHub | the same, plus "AI" |
| preferredSkills | AI concepts, inference, agent development, electronics | electronics, inference, agent development |

**Result:** **Not fixed.** After the prompt change, the re-extraction still returned `not_stated` for `remoteStatus`, so `gpt-4o-mini` did not apply the new rule to the line "Flexible Work Model: Balance in-office collaboration with time at home". Two other fields did change even though the edit had nothing to do with skills: "AI" was added to `requiredSkills`, and "AI concepts" was dropped from `preferredSkills` ("inference" and "agent development" stayed preferred). That moves the AI skills partly in the direction I flagged in the check, but it is most likely ordinary run-to-run variation rather than an effect of my change, so I do not count it as a fix. I ran the check without `--write`, so the saved posting, the market analysis and the probe map are unchanged. A deterministic code-side check, like the existing currency rule, would probably be more reliable than a prompt rule for this field. I have not implemented it.

## Known limitations left unfixed

- Soft skills and competencies are not captured consistently (`competenciesAndValues` is empty in both postings checked).
- Posting B's pay period was inferred, and its "interview process" holds eligibility text rather than an interview process.
- Required versus preferred is a judgment call for "You have…" style lists (Posting B's AI skills), and re-extracting the same posting moved some of those skills between lists.
- The hybrid prompt rule did not change the model's output (see the re-check), so Posting B's `remoteStatus` is still wrong in the saved data.