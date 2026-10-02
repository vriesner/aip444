const { exec } = require("child_process");
const util = require("util");
const execAsync = util.promisify(exec);

const path = require("path");
const { readFileSync, writeFileSync } = require("node:fs");

require("dotenv").config({
  path: path.resolve(__dirname, "../.env"),
});

console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const MODEL_ONE = "google/gemini-3.1-flash-image";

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
// Read the SYSTEM_PROMPT.md
// ---------------------------------------------
function getFileContents(filePath, description) {
  try {
    return readFileSync(filePath, "utf-8");
  } catch (err) {
    console.error(`❌ Error: ${description} not found: ${filePath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }
}

const systemPrompt = getFileContents(
  path.resolve(__dirname, "SYSTEM_PROMPT.md"),
  "System prompt file",
);

// ---------------------------------------------
// Read the USER_PROMPT.md
// ---------------------------------------------
const userPrompt = getFileContents(
  path.resolve(__dirname, "USER_PROMPT.md"),
  "User prompt file"
);

// ---------------------------------------------
// Make the API Call
// ---------------------------------------------
async function generateImage() {
  try {
    console.log("Generating image...\n");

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

      // Request image generation
      modalities: ["image", "text"],
    });

    const images = completion.choices[0]?.message?.images;

    if (!images || images.length === 0) {
      console.error("❌ Model did not return an image.");
      process.exit(1);
    }

    console.log(`✅ Generated ${images.length} image(s).`);

    const imageUrl = images[0]?.image_url?.url;

    if (!imageUrl) {
      console.error("❌ Image data was missing from the response.");
      process.exit(1);
    }

    // Remove "data:image/png;base64," from the beginning
    const base64Data = imageUrl.split(",")[1];

    if (!base64Data) {
      console.error("❌ Could not decode image data.");
      process.exit(1);
    }

    const outputPath = path.resolve(
      __dirname,
      "william-turnaround.png",
    );

    writeFileSync(
      outputPath,
      Buffer.from(base64Data, "base64"),
    );

    console.log(`✅ Image saved to: ${outputPath}`);

  } catch (err) {
    console.error("❌ Error generating image");

    if (err.response) {
      console.error(err.response.data);
    } else {
      console.error(err.message);
    }

    process.exit(1);
  }
}

generateImage();