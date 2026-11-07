// AIP444 Lab-06
// utils.ts

import { readFile } from "fs/promises";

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
    topN: number = 5
): Promise<(ProductEntry & { similarityScore: number; rerankScore: number })[]> {

    // Convert candidate products into document strings
    const documents = candidates.map(candidate =>
        serializeProduct(candidate.product)
    );

    // Send the query and documents to OpenRouter
    const response = await fetch("https://openrouter.ai/api/v1/rerank", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            model: "cohere/rerank-4-pro",
            query,
            documents,
            top_n: topN
        })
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
    return data.results.map(result => ({
        ...candidates[result.index],
        rerankScore: result.relevance_score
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
        readFile("vectors.tsv", "utf-8")
    ]);

    // Convert JSON text into product objects
    const products: Product[] = JSON.parse(productsContent);

    // Convert TSV text into arrays of numbers
    const vectors: number[][] = vectorsContent
        .trim()
        .split("\n")
        .map(line => line.split("\t").map(Number));

    // Make sure every product has a corresponding vector
    if (products.length !== vectors.length) {
        throw new Error(
            `Product/vector count mismatch: ${products.length} products, ${vectors.length} vectors.`
        );
    }

    // Make sure all vectors have the same dimensions
    const dimensions = vectors[0]?.length ?? 0;

    if (dimensions === 0 || vectors.some(vector => vector.length !== dimensions)) {
        throw new Error("Embedding vectors have inconsistent dimensions.");
    }

    // Pair each product with its matching vector
    return products.map((product, index) => ({
        product,
        embedding: vectors[index]
    }));
}