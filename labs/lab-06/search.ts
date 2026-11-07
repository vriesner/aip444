// AIP444 Lab-06
// search.ts

import dotenv from "dotenv";
import OpenAI from "openai";
import path from "path";
import { createInterface } from "readline/promises";
import { stdin, stdout } from "process";
import { loadDatabase, dotProduct } from "./utils.js";

// Load environment variables from repository root
dotenv.config({
    path: path.resolve(__dirname, "../../.env")
});

// ---------------------------------------------
// Model and search configuration
// ---------------------------------------------
const EMBEDDING_MODEL = "openai/text-embedding-3-small";
const MIN_SIMILARITY_SCORE = 0.25;
const MAX_RESULTS = 5;

// ---------------------------------------------
// OpenRouter SDK initialization
// ---------------------------------------------
const client = new OpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: "https://openrouter.ai/api/v1"
});

// ---------------------------------------------
// Generate an embedding for the search query
// ---------------------------------------------
async function generateQueryEmbedding(query: string): Promise<number[]> {

    const response = await client.embeddings.create({
        model: EMBEDDING_MODEL,
        input: query
    });

    return response.data[0].embedding;
}

// ---------------------------------------------
// Search the product database
// ---------------------------------------------
async function searchProducts(query: string, database: Awaited<ReturnType<typeof loadDatabase>>) {

    // Generate the query embedding
    const queryEmbedding = await generateQueryEmbedding(query);

    // Calculate similarity against every product
    const results = database.map(entry => ({
        product: entry.product,
        score: dotProduct(queryEmbedding, entry.embedding)
    }));

    // Sort from highest similarity to lowest
    results.sort((a, b) => b.score - a.score);

    // Remove results below the minimum similarity threshold
    const filteredResults = results.filter(
        result => result.score >= MIN_SIMILARITY_SCORE
    );

    // Return only the top five results
    return filteredResults.slice(0, MAX_RESULTS);
}

// ---------------------------------------------
// Display search results
// ---------------------------------------------
function displayResults(results: Awaited<ReturnType<typeof searchProducts>>): void {

    if (results.length === 0) {
        console.log("I'm sorry, we don't have anything like that in stock.");
        return;
    }

    console.log("\nSearch results:");

    results.forEach((result, index) => {
        console.log(`\n${index + 1}. ${result.product.title}`);
        console.log(`   Category: ${result.product.category}`);
        console.log(`   Price: $${result.product.price}`);
        console.log(`   Similarity score: ${result.score.toFixed(4)}`);
    });
}

// ---------------------------------------------
// Main interactive search loop
// ---------------------------------------------
async function main(): Promise<void> {

    const database = await loadDatabase();

    console.log(`Loaded ${database.length} products.`);
    console.log(`Minimum similarity score: ${MIN_SIMILARITY_SCORE}`);
    console.log("Enter a search query, or type 'exit' to quit.");

    const rl = createInterface({
        input: stdin,
        output: stdout
    });

    try {

        while (true) {

            const query = (await rl.question("\nSearch: ")).trim();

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

main().catch(error => {
    console.error("Application failed:", error);
    process.exitCode = 1;
});