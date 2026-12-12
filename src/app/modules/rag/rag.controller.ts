import { Request, Response } from "express";
import httpStatus from "http-status";
import config from "../../../config";
import { prisma } from "../../../lib/prisma";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { RagAssistant } from "./rag.assistant";
import { RagIndexing } from "./rag.indexing";
import { RagSearch } from "./rag.search";

const chat = catchAsync(async (req: Request, res: Response) => {
  const result = await RagAssistant.chat(req.body.messages);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Assistant reply generated successfully!",
    data: result,
  });
});

const getSimilarProducts = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const limit = Number(req.query.limit) || 8;
  const ids = await RagSearch.similarProductIds(productId, limit);
  const result = await RagSearch.getProductCards(ids);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Similar products retrieved successfully!",
    data: result,
  });
});

const reindexProducts = catchAsync(async (req: Request, res: Response) => {
  const result = await RagIndexing.reindexAllProducts({
    force: req.body?.force === true,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Re-index complete: ${result.embedded} product(s) embedded.`,
    data: result,
  });
});

const getStats = catchAsync(async (_req: Request, res: Response) => {
  const [totalProducts, indexedProducts, lastIndexed] = await Promise.all([
    prisma.product.count({ where: { isDeleted: false } }),
    prisma.productEmbedding.count({
      where: { product: { isDeleted: false } },
    }),
    prisma.productEmbedding.findFirst({
      orderBy: { updatedAt: "desc" },
      select: { updatedAt: true },
    }),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Assistant index stats retrieved successfully!",
    data: {
      totalProducts,
      indexedProducts,
      notIndexed: totalProducts - indexedProducts,
      lastIndexedAt: lastIndexed?.updatedAt ?? null,
      embeddingModel: config.openai.embedding_model,
      chatModel: config.openai.chat_model,
      configured: Boolean(config.openai.api_key),
    },
  });
});

export const RagController = {
  chat,
  getSimilarProducts,
  reindexProducts,
  getStats,
};
