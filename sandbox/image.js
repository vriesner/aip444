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
// Model configuration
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
// Reference Image
// ---------------------------------------------
const referenceImagePath = process.argv[2];

if (!referenceImagePath) {
  console.error(
    "❌ Error: No reference image supplied.",
  );

  console.error(
    "Usage: node generate.js <image-file>",
  );

  console.error(
    "Example: node generate.js william-reference.png",
  );

  process.exit(1);
}

const absoluteReferencePath = path.resolve(
  process.cwd(),
  referenceImagePath,
);

// ---------------------------------------------
// Read Reference Image
// ---------------------------------------------
function getImageDataUrl(filePath) {
  try {
    const imageBuffer = readFileSync(filePath);

    const extension = path
      .extname(filePath)
      .toLowerCase();

    let mimeType;

    switch (extension) {
      case ".png":
        mimeType = "image/png";
        break;

      case ".jpg":
      case ".jpeg":
        mimeType = "image/jpeg";
        break;

      case ".webp":
        mimeType = "image/webp";
        break;

      case ".heic":
        mimeType = "image/heic";
        break;

      case ".heif":
        mimeType = "image/heif";
        break;

      default:
        console.error(
          `❌ Unsupported image format: ${extension}`,
        );

        console.error(
          "Supported formats: PNG, JPG, JPEG, WEBP, HEIC, HEIF",
        );

        process.exit(1);
    }

    const base64 = imageBuffer.toString("base64");

    return `data:${mimeType};base64,${base64}`;
  } catch (err) {
    console.error(
      `❌ Error reading reference image: ${filePath}`,
    );

    console.error(`   ${err.message}`);

    process.exit(1);
  }
}

const referenceImage = getImageDataUrl(
  absoluteReferencePath,
);

// ---------------------------------------------
// OpenRouter SDK Initialization
// ---------------------------------------------
const OpenAI = require("openai");

const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: OPENROUTER_API_KEY,
});

// ---------------------------------------------
// Read System Prompt
// ---------------------------------------------
function getFileContents(filePath, description) {
  try {
    return readFileSync(filePath, "utf-8");
  } catch (err) {
    console.error(
      `❌ Error: ${description} not found: ${filePath}`,
    );

    console.error(`   ${err.message}`);

    process.exit(1);
  }
}

const systemPrompt = getFileContents(
  path.resolve(__dirname, "SYSTEM_PROMPT.md"),
  "System prompt file",
);

// ---------------------------------------------
// Read User Prompt
// ---------------------------------------------
const userPrompt = getFileContents(
  path.resolve(__dirname, "USER_PROMPT.md"),
  "User prompt file",
);

// ---------------------------------------------
// Generate Image
// ---------------------------------------------
async function generateImage() {
  try {
    console.log(
      `Reference image: ${absoluteReferencePath}`,
    );

    console.log(
      `Model: ${MODEL_ONE}`,
    );

    console.log(
      "Generating anatomical base turnaround...\n",
    );

    const completion =
      await openai.chat.completions.create({
        model: MODEL_ONE,

        messages: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: userPrompt,
              },
              {
                type: "image_url",
                image_url: {
                  url: referenceImage,
                },
              },
            ],
          },
        ],

        modalities: ["image", "text"],
      });

    const message =
      completion.choices[0]?.message;

    if (!message) {
      console.error(
        "❌ Model returned an empty response.",
      );

      process.exit(1);
    }

    const images = message.images;

    if (!images || images.length === 0) {
      console.error(
        "❌ Model did not return an image.",
      );

      console.log(
        "Model response:",
        message,
      );

      process.exit(1);
    }

    console.log(
      `✅ Generated ${images.length} image(s).`,
    );

    const imageUrl =
      images[0]?.image_url?.url;

    if (!imageUrl) {
      console.error(
        "❌ Image data was missing from the response.",
      );

      process.exit(1);
    }

    // ---------------------------------------------
    // Decode Base64 Image
    // ---------------------------------------------

    const base64Data =
      imageUrl.split(",")[1];

    if (!base64Data) {
      console.error(
        "❌ Could not decode image data.",
      );

      process.exit(1);
    }

    // ---------------------------------------------
    // Save Output
    // ---------------------------------------------

    const outputPath = path.resolve(
      __dirname,
      "william-base-body.png",
    );

    writeFileSync(
      outputPath,
      Buffer.from(base64Data, "base64"),
    );

    console.log(
      `✅ Image saved to: ${outputPath}`,
    );

  } catch (err) {
    console.error(
      "❌ Error generating image",
    );

    if (err.response) {
      console.error(
        err.response.data,
      );
    } else {
      console.error(
        err.message,
      );
    }

    process.exit(1);
  }
}

generateImage();