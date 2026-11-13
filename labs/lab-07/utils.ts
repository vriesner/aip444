// AIP444 Lab-06
// utils.ts

import { readFile } from "fs/promises";
import dotenv from "dotenv";
import OpenAI from "openai";
import path from "path";

// Load environment variables
dotenv.config({
  path: path.resolve(__dirname, "../../.env"),
});

// Model and search configuration
const EMBEDDING_MODEL = "openai/text-embedding-3-small";
const MIN_SIMILARITY_SCORE = 0.17;
const MAX_RESULTS = 5;
const CANDIDATE_LIMIT = 20;

// OpenRouter SDK initialization
const client = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
});

// Generate an embedding for the search query
async function generateQueryEmbedding(query: string): Promise<number[]> {
  const response = await client.embeddings.create({
    model: EMBEDDING_MODEL,
    input: query,
  });

  return response.data[0].embedding;
}

export interface Product {
  id: number;
  title: string;
  description: string;
  category: string;
  tags: string[];
  brand?: string;
  price: number;
}

// A product paired with its embedding vector
export interface ProductEntry {
  product: Product;
  embedding: number[];
}

// A product with its original vector similarity and reranking scores
export interface RerankedProduct {
  product: Product;
  embedding: number[];
  similarityScore: number;
  rerankScore: number;
}

export function serializeProduct(product: Product): string {
  return `Title: ${product.title} | Category: ${product.category} | Description: ${product.description} | Tags: ${product.tags.join(", ")} | Brand: ${product.brand ?? "Unknown"}`;
}

// ---------------------------------------------
// Rerank search candidates using OpenRouter
// ---------------------------------------------
export async function rerankResults(
  query: string,
  candidates: (ProductEntry & { similarityScore: number })[],
  topN: number = 5,
): Promise<
  (ProductEntry & { similarityScore: number; rerankScore: number })[]
> {
  // Convert candidate products into document strings
  const documents = candidates.map((candidate) =>
    serializeProduct(candidate.product),
  );

  // Send the query and documents to OpenRouter
  const response = await fetch("https://openrouter.ai/api/v1/rerank", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "cohere/rerank-4-pro",
      query,
      documents,
      top_n: topN,
    }),
  });

  // Check whether the API request succeeded
  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Reranking failed (${response.status}): ${error}`);
  }

  // Read the reranking response
  const data: {
    results: {
      index: number;
      relevance_score: number;
    }[];
  } = await response.json();

  // Attach the reranking score to each matching product
  return data.results.map((result) => ({
    ...candidates[result.index],
    rerankScore: result.relevance_score,
  }));
}

// ---------------------------------------------
// Calculate the dot product between two vectors
// ---------------------------------------------
export function dotProduct(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new Error("Vectors must have the same dimensions.");
  }

  return a.reduce((sum, value, index) => {
    return sum + value * b[index];
  }, 0);
}

// ---------------------------------------------
// Load products and their embedding vectors
// ---------------------------------------------
export async function loadDatabase(): Promise<ProductEntry[]> {
  // Read both files at the same time
  const [productsContent, vectorsContent] = await Promise.all([
    readFile("products.json", "utf-8"),
    readFile("vectors.tsv", "utf-8"),
  ]);

  // Convert JSON text into product objects
  const products: Product[] = JSON.parse(productsContent);

  // Convert TSV text into arrays of numbers
  const vectors: number[][] = vectorsContent
    .trim()
    .split("\n")
    .map((line) => line.split("\t").map(Number));

  // Make sure every product has a corresponding vector
  if (products.length !== vectors.length) {
    throw new Error(
      `Product/vector count mismatch: ${products.length} products, ${vectors.length} vectors.`,
    );
  }

  // Make sure all vectors have the same dimensions
  const dimensions = vectors[0]?.length ?? 0;

  if (
    dimensions === 0 ||
    vectors.some((vector) => vector.length !== dimensions)
  ) {
    throw new Error("Embedding vectors have inconsistent dimensions.");
  }

  // Pair each product with its matching vector
  return products.map((product, index) => ({
    product,
    embedding: vectors[index],
  }));
}

// ---------------------------------------------
// Search the product database
// ---------------------------------------------
export async function searchProducts(
  query: string,
  database: Awaited<ReturnType<typeof loadDatabase>>,
  minScore: number = MIN_SIMILARITY_SCORE,
) {
  // 1. Generate the query embedding
  const queryEmbedding = await generateQueryEmbedding(query);

  // 2. Calculate similarity against every product
  const results = database.map((entry) => ({
    ...entry,
    similarityScore: dotProduct(queryEmbedding, entry.embedding),
  }));

  // 3. Sort from highest similarity to lowest
  results.sort((a, b) => b.similarityScore - a.similarityScore);

  /**
  // TEMPORARY: Inspect the top three vector matches before filtering
  console.log("\nTop 3 vector matches (before threshold):");

  results.slice(0, 3).forEach((result, index) => {
    console.log(
      `${index + 1}. ${result.product.title} - ` +
        `Score: ${result.similarityScore.toFixed(4)}`,
    );
  });
   */

  // 4. Remove results below the minimum similarity threshold
  const filteredResults = results.filter(
    (result) => result.similarityScore >= minScore,
  );

  // 5. Retrieve the top 20 candidates
  const candidates = filteredResults.slice(0, CANDIDATE_LIMIT);

  // 6. Return an empty array if no candidates were found
  if (candidates.length === 0) {
    return [];
  }

  // 7. Rerank candidates and return the top five
  return await rerankResults(query, candidates, MAX_RESULTS);
}
