// src/phase3/renderInterviewReport.ts
// Renders reports/interviews/<session-id>.html from scorecard.json (no LLM call).

import type { Dimension, ScoredExchange, Scorecard } from "../lib/interviewSchemas.js";
import { DIMENSIONS } from "../lib/interviewSchemas.js";
import type { FinalProbeMap } from "../lib/schemas.js";
import { STAGES } from "./stages.js";

const DIM_LABEL: Record<Dimension, string> = {
  specificity: "Specificity",
  structure: "Structure",
  technicalAccuracy: "Technical accuracy",
  relevance: "Relevance",
  evidence: "Evidence",
};

const esc = (s: string | null | undefined) =>
  (s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const stageLabel = (id: string) => STAGES.find((s) => s.id === id)?.label ?? id;

function scoreClass(v: number | null): string {
  if (v === null) return "na";
  if (v >= 4) return "hi";
  if (v >= 3) return "mid";
  return "lo";
}

function averagesBlock(sc: Scorecard): string {
  return DIMENSIONS.map((d) => {
    const v = sc.averages[d];
    const width = v === null ? 0 : (v / 5) * 100;
    return `<div class="avg">
      <span class="avg-label">${DIM_LABEL[d]}</span>
      <span class="avg-track"><span class="avg-fill ${scoreClass(v === null ? null : Math.round(v))}" style="width:${width}%"></span></span>
      <span class="avg-val">${v === null ? "n/a" : v.toFixed(1)}</span>
    </div>`;
  }).join("");
}

function scoreStrip(x: ScoredExchange): string {
  if (!x.scores) return "";
  return `<div class="strip" role="list" aria-label="Scores out of 5">${DIMENSIONS.map((d) => {
    const v = x.scores![d];
    return `<div class="cell ${scoreClass(v)}" role="listitem">
      <span class="cell-val">${v ?? "n/a"}</span><span class="cell-lab">${DIM_LABEL[d]}</span></div>`;
  }).join("")}</div>`;
}

function turn(label: string, q: string, a: string | null, follow = false): string {
  return `<div class="turn${follow ? " follow" : ""}">
    <p class="q"><span class="who">${esc(label)}</span>${esc(q)}</p>
    ${a === null ? `<p class="a missing">No answer recorded.</p>` : `<p class="a">${esc(a)}</p>`}
  </div>`;
}

function exchangeBlock(x: ScoredExchange): string {
  const turns =
    turn(`${x.questionId}`, x.main.question, x.main.answer) +
    x.followups.map((f) => turn(`Follow-up ${f.questionId}`, f.question, f.answer, true)).join("");

  if (!x.graded) {
    return `<article class="ex">${turns}<p class="note">${esc(x.gradeNote)}. Not scored.</p></article>`;
  }

  const ok = x.quoteStatus === "verified";
  const badge = ok
    ? `<span class="badge ok">Quote verified in your answer</span>`
    : x.quoteStatus === "empty"
      ? `<span class="badge warn">No quote given</span>`
      : x.quoteStatus === "too_long"
        ? `<span class="badge warn">Quote is too long</span>`
        : `<span class="badge warn">Quote not found verbatim in your answers</span>`;

  return `<article class="ex">
    ${turns}
    ${scoreStrip(x)}
    <figure class="evidence${ok ? "" : " flagged"}">
      ${x.evidenceQuote ? `<blockquote>${esc(x.evidenceQuote)}</blockquote>` : ""}
      <figcaption>${badge}</figcaption>
    </figure>
    <p class="fb">${esc(x.feedback)}</p>
    <p class="next"><strong>Next time:</strong> ${esc(x.improvement)}</p>
  </article>`;
}

function questionReview(sc: Scorecard): string {
  if (sc.exchanges.length === 0) return `<p class="note">No questions were asked in this session.</p>`;
  const stages = [...new Set(sc.exchanges.map((x) => x.stage))];
  return stages
    .map(
      (s) => `<section class="stage"><h3>${esc(stageLabel(s))}</h3>
      ${sc.exchanges.filter((x) => x.stage === s).map(exchangeBlock).join("")}</section>`,
    )
    .join("");
}

function practiceBlock(sc: Scorecard, pm: FinalProbeMap): string {
  const probes = pm.probes.filter((p) => sc.weaknessProbeTopics.includes(p.topic));
  const probeHtml = probes.length
    ? `<h3>Related probe-map entries</h3>${probes
        .map(
          (p) => `<div class="probe"><p class="probe-topic">${esc(p.topic)}
          <span class="triage">${p.triage === "needs_work_first" ? "Needs work first" : "Talking point"}</span></p>
          <p>${esc(p.preparationStrategy)}</p></div>`,
        )
        .join("")}`
    : "";

  return `<div class="sw">
      <div class="sw-item good"><h3>Top strength</h3><p>${esc(sc.topStrength)}</p></div>
      <div class="sw-item work"><h3>Top weakness</h3><p>${esc(sc.topWeakness)}</p></div>
    </div>
    ${probeHtml}
    <h3>Practice items</h3>
    <ul class="practice">${sc.practiceItems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`;
}

export function renderInterviewReport(sc: Scorecard, pm: FinalProbeMap): string {
  const date = new Date(sc.startedAt).toLocaleString();
  const graded = sc.exchanges.filter((x) => x.graded).length;
  const costLabel = `$${sc.cost.costUsd.toFixed(4)} USD${sc.cost.estimated ? " (estimate: some calls reported no cost)" : ""}`;
  const title = `${sc.targetTitle}${sc.company ? ` at ${sc.company}` : ""}`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Interview report: ${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=Source+Serif+4:opsz,wght@8..60,500;8..60,650&display=swap" rel="stylesheet">
<style>
:root {
  --page: #f3f5f8; --paper: #ffffff; --ink: #1b2638; --muted: #5a6577; --line: #dde2ea;
  --teal: #0e6f6a; --teal-bg: #e3f2f0; --amber: #9a5806; --amber-bg: #fbf0df;
  --red: #a2402f; --red-bg: #f8e6e2; --na-bg: #eef0f3;
  --serif: "Source Serif 4", Georgia, "Times New Roman", serif;
  --sans: "IBM Plex Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page: #10151d; --paper: #18202b; --ink: #e5e9f0; --muted: #9aa5b5; --line: #2b3542;
    --teal: #5cc2b8; --teal-bg: #15322f; --amber: #e3a54f; --amber-bg: #33270f;
    --red: #e68a79; --red-bg: #3a1d18; --na-bg: #222b37;
  }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--page); color: var(--ink); font: 16px/1.6 var(--sans); }
main { max-width: 860px; margin: 0 auto; padding: 48px 20px 80px; }
h1, h2, h3 { font-family: var(--serif); font-weight: 650; line-height: 1.25; }
h1 { font-size: 2.1rem; margin: 0 0 6px; }
h2 { font-size: 1.5rem; margin: 56px 0 16px; padding-bottom: 8px; border-bottom: 2px solid var(--ink); }
h3 { font-size: 1.15rem; margin: 28px 0 10px; }
.sub { color: var(--muted); margin: 0; }
.panel { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 22px 24px; }
dl.meta { display: grid; grid-template-columns: max-content 1fr; gap: 6px 20px; margin: 0 0 20px; }
dl.meta dt { color: var(--muted); }
dl.meta dd { margin: 0; }
.avg { display: grid; grid-template-columns: 150px 1fr 44px; align-items: center; gap: 12px; margin: 8px 0; }
.avg-track { height: 10px; background: var(--na-bg); border-radius: 5px; overflow: hidden; }
.avg-fill { display: block; height: 100%; border-radius: 5px; }
.avg-fill.hi { background: var(--teal); } .avg-fill.mid { background: var(--amber); } .avg-fill.lo { background: var(--red); }
.avg-val { text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; }
.hint { color: var(--muted); font-size: .9rem; margin: 14px 0 0; }
.stage h3 { color: var(--muted); font-family: var(--sans); font-weight: 600; font-size: 1rem; }
.ex { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 22px 24px; margin: 0 0 18px; }
.turn { margin-bottom: 14px; }
.turn.follow { margin-left: 18px; padding-left: 14px; border-left: 3px solid var(--line); }
.q { font-family: var(--serif); font-size: 1.08rem; margin: 0 0 6px; }
.who { display: inline-block; font-family: var(--sans); font-size: .8rem; font-weight: 600; color: var(--muted); margin-right: 8px; }
.a { margin: 0; white-space: pre-wrap; max-width: 72ch; }
.a.missing, .note { color: var(--muted); font-style: italic; }
.strip { display: grid; grid-template-columns: repeat(5, 1fr); gap: 4px; margin: 18px 0 14px; }
.cell { border-radius: 6px; padding: 8px 6px; text-align: center; }
.cell.hi { background: var(--teal-bg); color: var(--teal); }
.cell.mid { background: var(--amber-bg); color: var(--amber); }
.cell.lo { background: var(--red-bg); color: var(--red); }
.cell.na { background: var(--na-bg); color: var(--muted); }
.cell-val { display: block; font-size: 1.35rem; font-weight: 600; line-height: 1.1; }
.cell-lab { display: block; font-size: .74rem; }
.evidence { margin: 0 0 12px; padding: 10px 16px; border-left: 4px solid var(--teal); background: var(--teal-bg); border-radius: 0 8px 8px 0; }
.evidence.flagged { border-left-color: var(--amber); background: var(--amber-bg); }
.evidence blockquote { margin: 0 0 6px; font-family: var(--serif); font-style: italic; }
.badge { font-size: .82rem; font-weight: 600; }
.badge.ok { color: var(--teal); } .badge.warn { color: var(--amber); }
.fb { margin: 0 0 8px; }
.next { margin: 0; }
.sw { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.sw-item { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 18px 20px; border-top: 4px solid var(--teal); }
.sw-item.work { border-top-color: var(--amber); }
.sw-item h3 { margin-top: 0; }
.sw-item p { margin: 0; }
.probe { background: var(--paper); border: 1px solid var(--line); border-radius: 10px; padding: 14px 18px; margin-bottom: 10px; }
.probe p { margin: 4px 0; }
.probe-topic { font-weight: 600; }
.triage { font-weight: 500; font-size: .82rem; color: var(--amber); margin-left: 8px; }
.practice { padding-left: 1.2em; }
.practice li { margin-bottom: 8px; }
footer { margin-top: 56px; color: var(--muted); font-size: .88rem; }
@media (max-width: 620px) {
  .sw { grid-template-columns: 1fr; }
  .strip { grid-template-columns: repeat(3, 1fr); }
  .avg { grid-template-columns: 110px 1fr 40px; }
  dl.meta { grid-template-columns: 1fr; gap: 0; } dl.meta dd { margin-bottom: 8px; }
}
@media print { body { background: #fff; } .ex, .panel { break-inside: avoid; } }
</style>
</head>
<body>
<main>
  <header>
    <h1>Mock interview: ${esc(title)}</h1>
    <p class="sub">Session ${esc(sc.sessionId)}</p>
  </header>

  <h2>Session summary</h2>
  <div class="panel">
    <dl class="meta">
      <dt>Target</dt><dd>${esc(title)}</dd>
      <dt>Date</dt><dd>${esc(date)}</dd>
      <dt>Stages</dt><dd>${sc.stagesVisited.map((s) => esc(stageLabel(s))).join(", ") || "None"}</dd>
      <dt>Questions scored</dt><dd>${graded} of ${sc.exchanges.length}</dd>
      <dt>Session ended</dt><dd>${esc(sc.endReason)}</dd>
      <dt>Evidence quotes</dt><dd>${sc.quoteSummary.verified} verified, ${sc.quoteSummary.invalid} flagged</dd>
      <dt>Models</dt><dd>Interviewer ${esc(sc.interviewModel)}; grader ${esc(sc.graderModel)}</dd>
      <dt>Session cost</dt><dd>${esc(costLabel)}, including grading ($${sc.cost.gradingCostUsd.toFixed(4)}), ${sc.cost.calls} calls</dd>
    </dl>
    ${averagesBlock(sc)}
    <p class="hint">Average score out of 5 per dimension. Not-applicable technical scores are left out of the average.</p>
    ${sc.manipulationAttemptDetected ? `<p class="hint">The grader detected an answer that tried to influence scoring; it was scored on its merits.</p>` : ""}
  </div>

  <h2>Question review</h2>
  ${questionReview(sc)}

  <h2>What to practice</h2>
  ${practiceBlock(sc, pm)}

  <footer>Generated ${esc(new Date(sc.gradedAt).toLocaleString())} by the Interview Coach. Scores come from a separate grading call; quotes are checked against your recorded answers by code.</footer>
</main>
</body>
</html>
`;
}
