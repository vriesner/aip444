const { exec } = require("child_process");
const util = require("util");
const execAsync = util.promisify(exec);

require("dotenv").config({
  path: require("path").resolve(__dirname, "../../.env"),
});

console.log("AIP444 Fall 2026 - Lab 03");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const MODEL_ONE = "openai/gpt-6-luna";

// ---------------------------------------------
// API Key Validation
// ---------------------------------------------
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  console.log("❌ Error: OPENROUTER_API_KEY not found");
  process.exit(1);
}

// ---------------------------------------------
// OpenRouter SDK Initialization
// ---------------------------------------------
const OpenAI = require("openai");

const openai = new OpenAI({
  // Override the baseURL so that we use OpenRouter's API vs. OpenAI
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});