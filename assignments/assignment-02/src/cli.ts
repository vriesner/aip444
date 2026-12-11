// src/cli.ts

import { Command } from "commander";
import { setDebug, error } from "./lib/log.js";
import { analyzeMarket } from "./phase1/analyzeMarket.js";
import { buildProfile } from "./phase2/buildProfile.js";
import { runTarget } from "./phase3/target.js";
import { runInterview } from "./phase3/interview.js";
import { gradeSession } from "./phase3/grade.js";

console.log("AIP444 Fall 2026 - Assignment 02");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

const program = new Command();
program
  .name("interview-coach")
  .option("--debug", "verbose logging to stderr")
  .hook("preAction", () => {
    if (program.opts().debug) setDebug(true);
  });

program
  .command("analyze-market")
  .description(
    "Extract new postings from input/postings and rebuild the market analysis",
  )
  .action(async () => {
    await analyzeMarket();
  });

program
  .command("build-profile")
  .description(
    "Extract input/resume.pdf and build the probe map from the market analysis",
  )
  .action(async () => {
    await buildProfile();
  });

program
  .command("target")
  .description(
    "Extract a new target posting PDF and research its company (cached)",
  )
  .argument("<posting.pdf>", "path to the target posting, e.g. input/targets/acme.pdf")
  .option("--refresh-research", "ignore cached research and search again")
  .action(async (pdf: string, opts: { refreshResearch?: boolean }) => {
    await runTarget(pdf, opts);
  });

program
  .command("interview")
  .description("Run a mock interview for a target, then grade it and write the report")
  .requiredOption("--target <slug>", "target slug printed by the target command")
  .action(async (opts: { target: string }) => {
    await runInterview(opts.target);
  });

program
  .command("grade")
  .description(
    "Grade (or re-grade) a saved session transcript and rebuild its HTML report",
  )
  .requiredOption("--session <id>", "session id (folder name in data/interviews)")
  .action(async (opts: { session: string }) => {
    await gradeSession(opts.session);
  });

program.parseAsync().catch((e) => {
  error((e as Error).message);
  process.exit(1);
});
