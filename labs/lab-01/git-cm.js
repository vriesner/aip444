const { exec } = require("child_process");
const util = require("util");
const execAsync = util.promisify(exec);

require("dotenv").config({
  path: require("path").resolve(__dirname, "../../.env"),
});

console.log("AIP444 Fall 2026 - Lab 01");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// Model configurations
const MODEL_ONE = "nvidia/nemotron-3.5-lightning:free";
const MODEL_TWO = "deepseek/deepseek-v4-flash";

const isCreative = process.argv.includes("--creative");

// API Key Validation
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;

if (!OPENROUTER_API_KEY) {
  console.log("❌ Error: OPENROUTER_API_KEY not found");
  process.exit(1);
}

// OpenRouter SDK Initialization
const OpenAI = require("openai");

const openai = new OpenAI({
  // Override the baseURL so that we use OpenRouter's API vs. OpenAI
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
});

// Get Staged Git Changes
async function getStagedDiff() {
  try {
    const { stdout } = await execAsync("git diff --staged");

    const diff = stdout.trim();

    if (!diff) {
      console.log("❌ No staged changes found");
      process.exit(1);
    }

    console.log(`✅ Diff found: ${diff.length} characters`);

    return diff;
  } catch (error) {
    console.log("❌ Not a git repo");
    process.exit(1);
  }
}

// Generate Commit Message
async function generateCommitMessage(model, diff) {
  let systemPrompt;

  if (isCreative) {
    systemPrompt = `
You are an LLM running in a CLI tool that writes creative git commit messages.

You will be given a git diff.

Create a creative commit message that accurately describes the changes.

Use Gitmoji and write the message in the style of a medieval knight.

Respond with ONLY the commit message.
Do not provide Markdown.
Do not explain your reasoning.
Do not provide multiple messages.
`;
  } else {
    systemPrompt = `
You are an LLM running in a CLI tool that writes semantic git commit messages.

You will be given a git diff.

Create a commit message using the Conventional Commits standard.

Use one of these types when appropriate:
feat, fix, docs, style, refactor

The format should be:

type: description

Respond with ONLY the commit message.
Do not provide Markdown.
Do not explain your reasoning.
Do not provide multiple messages.
`;
  }

  const completion = await openai.chat.completions.create({
    model: model,
    temperature: isCreative ? 1.2 : 0.1,
    messages: [
      {
        role: "system",
        content: systemPrompt,
      },
      {
        role: "user",
        content: diff,
      },
    ],
  });

  return completion.choices[0].message.content.trim();
}

// Main Program
async function main() {
  const diff = await getStagedDiff();

  try {
    if (isCreative) {
      console.log("\nCREATIVE MODE\n");

      const messageOne = await generateCommitMessage(MODEL_ONE, diff);
      const messageTwo = await generateCommitMessage(MODEL_TWO, diff);

      console.log(`Model 1 (${MODEL_ONE}):`);
      console.log(messageOne);

      console.log("\n------------------------------\n");

      console.log(`Model 2 (${MODEL_TWO}):`);
      console.log(messageTwo);
    } else {
      console.log("\nNORMAl MODE\n");

      const messageOne = await generateCommitMessage(MODEL_ONE, diff);
      const messageTwo = await generateCommitMessage(MODEL_TWO, diff);

      console.log(`Model 1 (${MODEL_ONE}):`);
      console.log(messageOne);

      console.log("\n------------------------------\n");

      console.log(`Model 2 (${MODEL_TWO}):`);
      console.log(messageTwo);
    }
  } catch (error) {
    console.error("❌ Error generating commit message:");

    if (error.message) {
      console.error(error.message);
    } else {
      console.error(error);
    }

    process.exit(1);
  }
}

main();
