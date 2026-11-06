// AIP444 Lab-06
// indexer.ts

import dotenv from "dotenv";
import OpenAI from "openai";
import path from "path";
import { writeFile } from "fs/promises";
import { serializeProduct, Product } from "./utils.js";

// Load environment variables from repository root
dotenv.config({
    path: path.resolve(__dirname, "../../.env")
});

console.log("AIP444 Fall 2026 - Lab 06");
console.log("Victoria Friesner - 116534249");
console.log(
  `Run Date: ${new Date().toISOString().replace("T", " ").substring(0, 19)}`,
);
console.log("--------------------------------------------------------------");

// ---------------------------------------------
// Model configurations
// ---------------------------------------------
const MODEL_ONE = "openai/text-embedding-3-small";

// ---------------------------------------------
// OpenRouter SDK Initialization
// ---------------------------------------------
const client = new OpenAI({
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: "https://openrouter.ai/api/v1"
});

// ---------------------------------------------
// Fetch products from the API
// ---------------------------------------------
async function fetchProducts(): Promise<Product[]> {
    const response = await fetch(
        "https://dummyjson.com/products?limit=200"
    );

    if (!response.ok) {
        throw new Error(`Failed to fetch products: ${response.status}`);
    }

    const data: { products: Product[] } = await response.json();

    console.log(`Fetched ${data.products.length} products.`);

    return data.products;
}

// ---------------------------------------------
// Serialize and save products to a JSON file
// ---------------------------------------------
async function saveProducts(products: Product[]): Promise<void> {
    await writeFile(
        "products.json",
        JSON.stringify(products, null, 2),
        "utf-8"
    );

    console.log("Saved products.json");
}

// ---------------------------------------------
// Generate embeddings for the products
// ---------------------------------------------
async function generateEmbeddings(
    products: Product[]
): Promise<number[][]> {

    // Convert products into meaningful text
    const serializedProducts = products.map(serializeProduct);

    console.log("Generating embeddings...");

    // Send all serialized products in one API request
    const response = await client.embeddings.create({
        model: MODEL_ONE,
        input: serializedProducts
    });

    // Sort embeddings by their original input index
    const embeddings = response.data
        .sort((a, b) => a.index - b.index)
        .map(item => item.embedding);

    console.log(`Generated ${embeddings.length} embeddings.`);

    return embeddings;
}

// ---------------------------------------------
// Save embeddings to a TSV file
// ---------------------------------------------
async function saveVectors(vectors: number[][]): Promise<void> {

    const lines = vectors.map(vector => vector.join("\t"));

    await writeFile(
        "vectors.tsv",
        lines.join("\n"),
        "utf-8"
    );

    console.log("Saved vectors.tsv");
}

// ---------------------------------------------
// Save metadata to a TSV file
// ---------------------------------------------
async function saveMetadata(products: Product[]): Promise<void> {

    const lines = products.map(product => {
        const title = product.title.replace(/[\t\r\n]+/g, " ");
        const category = product.category.replace(/[\t\r\n]+/g, " ");

        return `${title}\t${category}`;
    });

    const content = ["Title\tCategory", ...lines].join("\n");

    await writeFile(
        "metadata.tsv",
        content,
        "utf-8"
    );

    console.log("Saved metadata.tsv");
}

// ---------------------------------------------
// Main function to orchestrate the indexing process
// ---------------------------------------------
async function main(): Promise<void> {

    try {
        const products = await fetchProducts();

        await saveProducts(products);

        const embeddings = await generateEmbeddings(products);

        await saveVectors(embeddings);

        await saveMetadata(products);

        console.log("\nIndexing completed successfully!");

    } catch (error) {
        console.error("Indexing failed:", error);
        process.exitCode = 1;
    }
}

main();