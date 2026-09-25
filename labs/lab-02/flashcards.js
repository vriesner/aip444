const { exec } = require("child_process");
const util = require("util");
const execAsync = util.promisify(exec);

require("dotenv").config({
  path: require("path").resolve(__dirname, "../../.env"),
});

console.log("AIP444 Fall 2026 - Lab 02");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const MODEL_ONE = "nvidia/nemotron-3.5-lightning:free";
const MODEL_TWO = "deepseek/deepseek-v4-flash";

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

// ---------------------------------------------
// Command Line Arguments
// ---------------------------------------------
const { parseArgs } = require('node:util');

function parseArguments() {
  const options = {
    cards: {
      type: 'string',
      short: 'c',
      default: '3',
    },
  };

  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({ options, allowPositionals: true }));
  } catch (err) {
    console.error('❌ Error parsing arguments:', err.message);
    process.exit(1);
  }

  // Check for notes path
  if (positionals.length === 0) {
    console.error('❌ Error: Please provide a path to notes file');
    console.error('Usage: node flashcards.js <notes-path> [--cards N]');
    process.exit(1);
  }

  const notesPath = positionals[0];
  const cards = parseInt(values.cards);

  // Validate cards range
  if (isNaN(cards) || cards < 1 || cards > 5) {
    console.error('❌ Error: --cards must be between 1 and 5');
    process.exit(1);
  }

  return { notesPath, cards };
}

// Usage
const { notesPath, cards } = parseArguments();

// ---------------------------------------------
// Read the SYSTEM_PROMPT.md and Notes File
// ---------------------------------------------
const { readFileSync } = require('node:fs');

function getFileContents(path, description) {
  try {
    return readFileSync(path, 'utf-8');
  } catch (err) {
    console.error(`❌ Error: ${description} not found: ${path}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }
}

// Usage
const systemPrompt = getFileContents('SYSTEM_PROMPT.md', 'System prompt file');
const notesContent = getFileContents(notesPath, 'Notes file');