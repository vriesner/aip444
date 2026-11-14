// AIP444 Lab-07
// query.ts

import { retrieve, rerank } from "./lib";

async function main(): Promise<void> {
  const query = process.argv.slice(2).join(" ").trim();
  if (!query) {
    console.error('Usage: npx tsx query.ts "How do I read a file?"');
    process.exit(1);
  }

  const candidates = await retrieve(query, 25);
  const top = await rerank(query, candidates, 5);

  console.log(`\nQuery: ${query}`);
  console.log(`Retrieved ${candidates.length} candidates, showing top ${top.length} after reranking:\n`);

  top.forEach((c, i) => {
    console.log(`${i + 1}. [${c.source}] ${c.breadcrumb}`);
    console.log(
      `   Chroma rank: #${c.chromaRank} | distance: ${c.distance.toFixed(4)} | ` +
        `similarity: ${c.similarity.toFixed(4)} | rerank: ${c.rerankScore?.toFixed(4)}`,
    );
  });
}

main().catch((error) => {
  console.error("Query failed:", error);
  process.exitCode = 1;
});