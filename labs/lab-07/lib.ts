// AIP444 Lab-07
// lib.ts

import dotenv from "dotenv";
import path from "path";
import OpenAI from "openai";
import { ChromaClient, type EmbeddingFunction } from "chromadb";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export const EMBEDDING_MODEL = "openai/text-embedding-3-small";
export const RERANK_MODEL = "cohere/rerank-v3.5"; // Part 3 of the lab uses this one
export const CHAT_MODEL = "google/gemini-3.1-flash-lite-preview";
export const COLLECTION_NAME = "node-docs";

const { OPENROUTER_API_KEY } = process.env;
if (!OPENROUTER_API_KEY) {
  console.error("Missing OPENROUTER_API_KEY environment variable");
  process.exit(1);
}

// OpenRouter via the OpenAI SDK (also used for chat in ask-node.ts)
export const openai = new OpenAI({
  apiKey: OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
});

// Custom Chroma embedding function backed by OpenRouter
class OpenRouterEmbeddingFunction implements EmbeddingFunction {
  async generate(texts: string[]): Promise<number[][]> {
    const response = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: texts,
    });
    // Keep the original order
    return response.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  }
}

export const embeddingFunction = new OpenRouterEmbeddingFunction();

export const chroma = new ChromaClient({ host: "localhost", port: 8000 });

export async function getCollection() {
  return chroma.getOrCreateCollection({
    name: COLLECTION_NAME,
    embeddingFunction,
    configuration: { hnsw: { space: "cosine" } },
  });
}

// ---------------------------------------------
// Types
// ---------------------------------------------
export interface RetrievedChunk {
  id: string;
  content: string;
  source: string;
  breadcrumb: string;
  distance: number;      // Chroma cosine distance (lower = better)
  similarity: number;    // 1 - distance
  chromaRank: number;    // 1-based rank before reranking
  rerankScore?: number;
}

// ---------------------------------------------
// Retrieve the top N chunks from Chroma
// ---------------------------------------------
export async function retrieve(
  query: string,
  nResults: number = 25,
): Promise<RetrievedChunk[]> {
  const collection = await getCollection();

  // queryTexts are embedded with the collection's embeddingFunction
  const result = await collection.query({
    queryTexts: [query],
    nResults,
  });

  const ids = result.ids[0] ?? [];
  const documents = result.documents[0] ?? [];
  const metadatas = result.metadatas[0] ?? [];
  const distances = result.distances?.[0] ?? [];

  return ids.map((id, i) => {
    const distance = distances[i] ?? 1;
    return {
      id,
      content: documents[i] ?? "",
      source: String(metadatas[i]?.source ?? "unknown"),
      breadcrumb: String(metadatas[i]?.breadcrumb ?? ""),
      distance,
      similarity: 1 - distance,
      chromaRank: i + 1,
    };
  });
}

// ---------------------------------------------
// Rerank candidates via the OpenRouter Rerank API
// ---------------------------------------------
export async function rerank(
  query: string,
  candidates: RetrievedChunk[],
  topN: number = 5,
): Promise<RetrievedChunk[]> {
  if (candidates.length === 0) return [];

  const response = await fetch("https://openrouter.ai/api/v1/rerank", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: RERANK_MODEL,
      query,
      documents: candidates.map((c) => c.content),
      top_n: topN,
    }),
  });

  if (!response.ok) {
    throw new Error(
      `Reranking failed (${response.status}): ${await response.text()}`,
    );
  }

  const data: { results: { index: number; relevance_score: number }[] } =
    await response.json();

  return data.results.map((r) => ({
    ...candidates[r.index],
    rerankScore: r.relevance_score,
  }));
}