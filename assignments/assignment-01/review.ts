import OpenAI from "openai";
import dotenv from "dotenv";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { zodFunction } from "openai/helpers/zod";

const execAsync = promisify(exec);

dotenv.config({
  path: path.resolve(__dirname, "../../.env"),
});

console.log("AIP444 Fall 2026 - Assignment 01");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const REVIEWER_MODEL = "openai/gpt-6-luna";
const JUDGE_MODEL = "REPLACE_WITH_JUDGE_MODEL";

// ---------------------------------------------
// API Key Validation
// ---------------------------------------------
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  console.error("Error: OPENROUTER_API_KEY not found in ../../.env");
  process.exit(1);
}

// ---------------------------------------------
// OpenRouter SDK Initialization
// ---------------------------------------------
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: OPENROUTER_API_KEY,
});