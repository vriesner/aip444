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
const MODEL_ONE = "deepseek/deepseek-v4-flash";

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
const { parseArgs } = require("node:util");

function parseArguments() {
  const options = {
    cards: {
      type: "string",
      short: "c",
      default: "3",
    },
  };

  let values, positionals;

  try {
    ({ values, positionals } = parseArgs({
      options,
      allowPositionals: true,
    }));
  } catch (err) {
    console.error("❌ Error parsing arguments:", err.message);
    process.exit(1);
  }

  // Check for notes path
  if (positionals.length === 0) {
    console.error("❌ Error: Please provide a path to notes file");
    console.error("Usage: node flashcards.js <notes-path> [--cards N]");
    process.exit(1);
  }

  const notesPath = positionals[0];
  const cards = parseInt(values.cards);

  // Validate cards range
  if (isNaN(cards) || cards < 1 || cards > 5) {
    console.error("❌ Error: --cards must be between 1 and 5");
    process.exit(1);
  }

  return { notesPath, cards };
}

// Usage
const { notesPath, cards } = parseArguments();

// ---------------------------------------------
// Read the SYSTEM_PROMPT.md and Notes File
// ---------------------------------------------
const { readFileSync } = require("node:fs");

function getFileContents(path, description) {
  try {
    return readFileSync(path, "utf-8");
  } catch (err) {
    console.error(`❌ Error: ${description} not found: ${path}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }
}

const systemPrompt = getFileContents(
  "SYSTEM_PROMPT.md",
  "System prompt file",
);

const notesContent = getFileContents(notesPath, "Notes file");

// ---------------------------------------------
// Build the User Prompt
// ---------------------------------------------
const userPrompt = `
Generate exactly ${cards} ACE flashcard(s) from the source notes below.

The requested number is a maximum, not a requirement. Generate fewer cards if the notes do not support the requested number. If the notes cannot support even one complete ACE card, return the required INSUFFICIENT NOTES message instead of generating a card.

IMPORTANT INSTRUCTIONS:

1. Use ONLY the information contained in the source notes.
2. Do NOT use outside knowledge or invent missing information.
3. Every ANSWER must be supported by the source notes.
4. Every EVIDENCE field MUST be an exact, direct, verbatim quote from the source notes.
5. Never fabricate, paraphrase, or modify an EVIDENCE quotation.
6. Expand every acronym used in the ANSWER. Only use an expansion if the source notes support it.
7. If an acronym cannot be safely expanded from the notes, avoid using that acronym in the ANSWER.
8. The MISCONCEPTION must sound like something a real student might actually say, not like a textbook definition.
9. The CORRECTION must be supported by facts contained in the notes.
10. If the notes do not contain enough information to create a valid card, do not invent one.
11. Keep the cards distinct and avoid testing the exact same concept repeatedly.
12. Follow the required ACE card format exactly.
13. You may reason through the notes and check your work before producing the final cards.
14. Your final cards must contain only information that can be verified from the source notes.

Required card format:

=== CARD [number] ===
-APPLICATION: [1-2 sentence real-world scenario where this concept is used or required]
-CHALLENGE: [A specific problem to solve in the application scenario]
-ANSWER: [Correct solution to the challenge with brief explanation. Expand all acronyms]
-EVIDENCE: "[Direct quote from source notes supporting the answer]"
-MISCONCEPTION: "[A misconception that a student might make, written as a quote of what they might say]"
-CORRECTION: [Why this misconception is wrong, citing facts from the notes]
===

SOURCE NOTES BEGIN
<<<
${notesContent}
>>>
SOURCE NOTES END

Remember: The source notes are the sole source of truth.
`;

// ---------------------------------------------
// Make the API Call
// ---------------------------------------------
async function generateCards() {
  try {
    console.log(`Generating ${cards} ACE flashcard(s)...\n`);

    const completion = await openai.chat.completions.create({
      model: MODEL_ONE,
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user",
          content: userPrompt,
        },
      ],
    });

    const output = completion.choices[0]?.message?.content;

    if (!output) {
      console.error("❌ Model returned an empty response.");
      process.exit(1);
    }

    // ---------------------------------------------
    // Extract all cards using regex
    // ---------------------------------------------
    const cardRegex = /=== CARD \d+ ===[\s\S]*?===/g;
    const extractedCards = output.match(cardRegex);

    if (!extractedCards || extractedCards.length === 0) {
      console.error("❌ No cards found in model output.");
      console.error("\nRaw model output:\n");
      console.error(output);
      process.exit(1);
    }

    console.log(
      `\n✅ Generated ${extractedCards.length} flashcard(s):\n`,
    );

    extractedCards.forEach((card) => {
      console.log(card);
      console.log();
    });
  } catch (err) {
    console.error("❌ Error generating flashcards:");

    if (err.response) {
      console.error(err.response.data);
    } else {
      console.error(err.message);
    }

    process.exit(1);
  }
}

// ---------------------------------------------
// Run
// ---------------------------------------------
generateCards();