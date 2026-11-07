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

export function serializeProduct(product: Product): string {
    return `Title: ${product.title} | Category: ${product.category} | Description: ${product.description} | Tags: ${product.tags.join(", ")} | Brand: ${product.brand ?? "Unknown"}`;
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