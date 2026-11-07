// AIP444 Lab-06
// search.ts

import { createInterface } from "readline/promises";
import { stdin, stdout } from "process";
import { loadDatabase, searchProducts } from "./utils";

// ---------------------------------------------
// Display search results
// ---------------------------------------------
function displayResults(
  results: Awaited<ReturnType<typeof searchProducts>>,
): void {
  if (results.length === 0) {
    console.log("I'm sorry, we don't have anything like that in stock.");
    return;
  }

  console.log("\nSearch results:");

  results.forEach((result, index) => {
    console.log(`\n${index + 1}. ${result.product.title}`);
    console.log(`   Category: ${result.product.category}`);
    console.log(`   Price: $${result.product.price}`);
    console.log(`   Rerank score: ${result.rerankScore.toFixed(4)}`);
    console.log(
      `   Vector similarity score: ${result.similarityScore.toFixed(4)}`,
    );
  });
}

// ---------------------------------------------
// Main interactive search loop
// ---------------------------------------------
async function main(): Promise<void> {
  const database = await loadDatabase();

  console.log(`Loaded ${database.length} products.`);
  console.log("Enter a search query, or type 'exit' to quit.");

  const rl = createInterface({
    input: stdin,
    output: stdout,
  });

  try {
    while (true) {
      const query = (await rl.question("\nWhat are you looking for? ")).trim();

      if (query.toLowerCase() === "exit") {
        console.log("Goodbye!");
        break;
      }

      if (query.length === 0) {
        continue;
      }

      try {
        const results = await searchProducts(query, database);
        displayResults(results);
      } catch (error) {
        console.error("Search failed:", error);
      }
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error("Application failed:", error);
  process.exitCode = 1;
});
