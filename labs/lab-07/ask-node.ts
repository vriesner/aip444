// AIP444 Lab-07
// ask-node.ts

import { retrieve, rerank, openai, CHAT_MODEL, type RetrievedChunk } from "./lib";

const TOP_K = 5; // tune this (3-5) through testing

function buildSystemPrompt(chunks: RetrievedChunk[]): string {
  const docs = chunks
    .map(
      (c) =>
        `  <doc source="${c.source}" breadcrumb="${c.breadcrumb}">\n${c.content}\n  </doc>`,
    )
    .join("\n");

  return `You are ask-node, an expert Node.js assistant that answers questions about Node.js.

Here is some context from the official documentation:

<context>
${docs}
</context>

Instructions:
1. Answer the user's question based ONLY on the provided context.
2. If the answer is not in the context, say "I don't have enough information to answer that."
3. Cite the source file(s) (e.g., fs.md) for your information.`;
}

async function main(): Promise<void> {
  const question = process.argv.slice(2).join(" ").trim();
  if (!question) {
    console.error('Usage: npx tsx ask-node.ts "How do I read a file?"');
    process.exit(1);
  }

  // 1. Retrieve  2. Rerank
  const candidates = await retrieve(question, 25);
  const topChunks = await rerank(question, candidates, TOP_K);
  //console.error(topChunks.map((c) => c.content).join("\n\n=====\n\n"));

  // Sources -> stderr (transparency/debugging)
  console.error("Sources:");
  topChunks.forEach((c, i) =>
    console.error(
      `  ${i + 1}. ${c.source} > ${c.breadcrumb} (rerank: ${c.rerankScore?.toFixed(3)})`,
    ),
  );
  console.error("");

  // 3. Augment  4. Generate
  const response = await openai.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      { role: "system", content: buildSystemPrompt(topChunks) },
      { role: "user", content: question },
    ],
  });

  // Answer -> stdout
  console.log(response.choices[0].message.content);
}

main().catch((error) => {
  console.error("ask-node failed:", error);
  process.exitCode = 1;
});