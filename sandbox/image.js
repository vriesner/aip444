const path = require("path");
const { readFileSync, writeFileSync } = require("node:fs");

require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

console.log(`Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`);
console.log("--------------------------------------------------------------");

const MODEL = "google/gemini-3.1-flash-image"; // verify this slug on OpenRouter

const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY;
if (!OPENROUTER_API_KEY) {
  console.error("❌ Error: OPENROUTER_API_KEY not found");
  process.exit(1);
}

// ---------------------------------------------
// Args: node generate.js [--ref image.png] [--prompt USER_PROMPT_MONO.md] [--name logo-mono]
// ---------------------------------------------
function getArg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const refArg = getArg("--ref", null);
const promptFile = getArg("--prompt", "USER_PROMPT.md");
const outName = getArg("--name", "ward-logo");

function getFileContents(filePath, description) {
  try {
    return readFileSync(filePath, "utf-8");
  } catch (err) {
    console.error(`❌ Error: ${description} not found: ${filePath}\n   ${err.message}`);
    process.exit(1);
  }
}

function getImageDataUrl(filePath) {
  const mimeTypes = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".heic": "image/heic",
    ".heif": "image/heif",
  };
  const ext = path.extname(filePath).toLowerCase();
  const mimeType = mimeTypes[ext];
  if (!mimeType) {
    console.error(`❌ Unsupported image format: ${ext}`);
    process.exit(1);
  }
  try {
    return `data:${mimeType};base64,${readFileSync(filePath).toString("base64")}`;
  } catch (err) {
    console.error(`❌ Error reading reference image: ${filePath}\n   ${err.message}`);
    process.exit(1);
  }
}

const OpenAI = require("openai");
const openai = new OpenAI({
  baseURL: "https://openrouter.ai/api/v1",
  apiKey: OPENROUTER_API_KEY,
});

const systemFile = getArg("--system", "SYSTEM_PROMPT.md");
const systemPrompt = getFileContents(path.resolve(__dirname, systemFile), "System prompt file");
const userPrompt = getFileContents(path.resolve(__dirname, promptFile), "User prompt file");

async function generateImage() {
  try {
    const userContent = [{ type: "text", text: userPrompt }];

    if (refArg) {
      const absoluteReferencePath = path.resolve(process.cwd(), refArg);
      console.log(`Reference image: ${absoluteReferencePath}`);
      userContent.push({
        type: "image_url",
        image_url: { url: getImageDataUrl(absoluteReferencePath) },
      });
    } else {
      console.log("Reference image: none");
    }

    console.log(`Model: ${MODEL}`);
    console.log(`Prompt: ${promptFile}`);
    console.log("Generating logo...\n");

    const completion = await openai.chat.completions.create({
      model: MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      modalities: ["image", "text"],
      // Optional, for a square logo/icon (supported on Gemini image models via OpenRouter):
      // image_config: { aspect_ratio: "1:1" },
    });

    const message = completion.choices[0]?.message;
    if (!message) {
      console.error("❌ Model returned an empty response.");
      process.exit(1);
    }

    // Show the model's concept notes, if any
    if (message.content) {
      console.log("Model notes:\n" + message.content + "\n");
    }

    const images = message.images;
    if (!images || images.length === 0) {
      console.error("❌ Model did not return an image.");
      console.log("Model response:", message);
      process.exit(1);
    }

    console.log(`✅ Generated ${images.length} image(s).`);

    // Save ALL images, timestamped so nothing is overwritten
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").substring(0, 19);

    images.forEach((img, i) => {
      const url = img?.image_url?.url;
      const base64Data = url?.split(",")[1];
      if (!base64Data) {
        console.error(`❌ Could not decode image ${i + 1}.`);
        return;
      }
      const outputPath = path.resolve(__dirname, `${outName}-${stamp}-${i + 1}.png`);
      writeFileSync(outputPath, Buffer.from(base64Data, "base64"));
      console.log(`✅ Saved: ${outputPath}`);
    });
  } catch (err) {
    console.error("❌ Error generating image");
    if (err.status) console.error(`Status: ${err.status}`);
    console.error(err.error ?? err.message);
    process.exit(1);
  }
}

generateImage();