import { RagIndexing } from "../app/modules/rag/rag.indexing";
import { isOpenAIConfigured } from "../app/lib/openai";
import { isRunDirectly, runScript } from "./runScript";

// Builds or refreshes the AI shopping assistant's product index.
// Run with: pnpm assistant:reindex            (only changed products)
//      or:  pnpm assistant:reindex --force    (re-embed every product)
//
// Safe to re-run: unchanged products are skipped, so a repeat run costs nothing.
// Needs OPENAI_API_KEY in .env and the product_embeddings migration applied.

const reindexAssistant = async () => {
  if (!isOpenAIConfigured()) {
    throw new Error("OPENAI_API_KEY is not set in .env");
  }

  const force = process.argv.includes("--force");
  console.log(`Indexing products for the assistant${force ? " (force)" : ""}...`);

  const result = await RagIndexing.reindexAllProducts({ force });

  console.log(
    `  Products: ${result.totalProducts} total, ${result.embedded} embedded, ` +
      `${result.unchanged} unchanged, ${result.removed} removed.`,
  );
};

if (isRunDirectly(import.meta.url)) void runScript(reindexAssistant);
