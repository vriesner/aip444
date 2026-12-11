// src/phase3/stages.ts
// Interview stages, shared by the interviewer and the report.

export const STAGES = [
  {
    id: "resume_deep_dive",
    label: "Resume deep-dive",
    goal:
      "Probe specific roles and projects on the resume: what the candidate " +
      "personally did, decisions, difficulties, and outcomes. Use probe-map " +
      "strengths and vague_claim probes.",
  },
  {
    id: "technical",
    label: "Technical",
    goal:
      "Test technical skills the target posting requires, grounded in the " +
      "candidate's projects. Probe missing or unsupported skills from the " +
      "probe map honestly (e.g. how they would approach it).",
  },
  {
    id: "behavioural",
    label: "Behavioural",
    goal:
      "Behavioural questions (teamwork, conflict, learning, ownership) tied to " +
      "the posting's responsibilities and any company culture research.",
  },
] as const;
export type StageId = (typeof STAGES)[number]["id"];
