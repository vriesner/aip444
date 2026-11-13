// AIP444 Lab-07
// indexer.ts

import path from "path";
import fs from "fs/promises";
import { chunkMarkdown } from "./chunker";
import { getCollection } from "./lib";

console.log("AIP444 Fall 2026 - Lab 07");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

const BATCH_SIZE = 100;
const MAX_CHARS = 20000; // guard against chunks that exceed the embedding token limit

async function main(): Promise<void> {
  const collection = await getCollection();

  const docsDir = path.join(".", "docs");
  const files = (await fs.readdir(docsDir)).filter((f) => f.endsWith(".md"));

  let total = 0;

  for (const file of files) {
    console.log(`Processing ${file}...`);
    const text = await fs.readFile(path.join(docsDir, file), "utf-8");

    const chunks = chunkMarkdown(text, file).filter(
      (c) => c.content.trim().length > 0,
    );
    if (chunks.length === 0) continue;

    for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
      const batch = chunks.slice(i, i + BATCH_SIZE);

      await collection.upsert({
        ids: batch.map((c) => c.id),
        documents: batch.map((c) => c.content.slice(0, MAX_CHARS)),
        metadatas: batch.map((c) => c.metadata),
      });
    }

    total += chunks.length;
    console.log(`  -> ${chunks.length} chunks`);
  }

  console.log(`\nIndexing complete! ${total} chunks indexed.`);
}

main().catch((error) => {
  console.error("Indexing failed:", error);
  process.exitCode = 1;
});