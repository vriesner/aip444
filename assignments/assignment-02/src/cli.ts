// src/cli.ts

import { Command } from "commander";
import { setDebug, error } from "./lib/log.js";
import { analyzeMarket } from "./phase1/analyzeMarket.js";

const program = new Command();
program
  .name("interview-coach")
  .option("--debug", "verbose logging to stderr")
  .hook("preAction", () => {
    if (program.opts().debug) setDebug(true);
  });

program
  .command("analyze-market")
  .description("Extract new postings from input/postings and rebuild the market analysis")
  .action(async () => {
    await analyzeMarket();
  });

program.parseAsync().catch((e) => {
  error((e as Error).message);
  process.exit(1);
});