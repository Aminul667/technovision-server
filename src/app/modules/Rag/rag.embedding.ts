import config from "../../../config";
import { getOpenAI } from "../../../lib/openai";

// OpenAI accepts up to 2048 inputs per request; 100 keeps each request small
// enough to finish well inside a serverless timeout.
const EMBEDDING_BATCH_SIZE = 100;

/** Embeds many texts, batching requests. Output order matches input order. */
const embedTexts = async (texts: string[]): Promise<number[][]> => {
  const openai = getOpenAI();
  const vectors: number[][] = [];

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH_SIZE) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH_SIZE);
    const response = await openai.embeddings.create({
      model: config.openai.embedding_model,
      input: batch,
    });

    // The API returns an `index` per item — sort by it rather than trusting
    // response order.
    const sorted = [...response.data].sort((a, b) => a.index - b.index);
    if (sorted.length !== batch.length) {
      throw new Error(
        `Embedding API returned ${sorted.length} vectors for ${batch.length} inputs`,
      );
    }
    vectors.push(...sorted.map((item) => item.embedding));
  }

  return vectors;
};

const embedText = async (text: string): Promise<number[]> => {
  const [vector] = await embedTexts([text]);
  if (!vector) throw new Error("Embedding API returned no vector");
  return vector;
};

/** pgvector text literal, e.g. "[0.1,0.2]" — bind it and cast with ::vector. */
const toVectorLiteral = (vector: number[]) => `[${vector.join(",")}]`;

export const RagEmbedding = {
  embedTexts,
  embedText,
  toVectorLiteral,
};
