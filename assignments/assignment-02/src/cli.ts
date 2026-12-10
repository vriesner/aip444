// src/cli.ts

import { Command } from "commander";
import { setDebug, error } from "./lib/log.js";
import { analyzeMarket } from "./phase1/analyzeMarket.js";
import { buildProfile } from "./phase2/buildProfile.js";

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

program.parseAsync().catch((e) => {
  error((e as Error).message);
  process.exit(1);
});
