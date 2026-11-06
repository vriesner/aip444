// AIP444 Lab-06
// utils.ts

export interface Product {
    id: number;
    title: string;
    description: string;
    category: string;
    tags: string[];
    brand?: string;
    price: number;
}

export function serializeProduct(product: Product): string {
    return `Title: ${product.title} | Category: ${product.category} | Description: ${product.description} | Tags: ${product.tags.join(", ")} | Brand: ${product.brand ?? "Unknown"}`;
}