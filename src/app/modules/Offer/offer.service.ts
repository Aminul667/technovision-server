import { recalculateProductDiscountedPrice } from "../../../helpers/offerUtils";
import { zodToPrisma } from "../../../helpers/zPrismaUtils";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { TAssignOffer, TOffer, TUnassignOffer, TUpdateOffer } from "./offer.interface";
import httpStatus from "http-status";

const getProductIdsByOfferId = async (offerId: string) => {
  const assignments = await prisma.offerAssignment.findMany({
    where: { offerId },
    select: { variant: { select: { productId: true } } },
  });
  return [...new Set(assignments.map((a) => a.variant.productId))];
};

const getProductIdsByVariantIds = async (variantIds: string[]) => {
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: { productId: true },
  });
  return [...new Set(variants.map((v) => v.productId))];
};

const addOfferIntoDB = async (payload: TOffer) => {
  const result = await prisma.offer.create({
    data: payload,
  });

  return result;
};

const getAllOffersFromDB = async () => {
  const result = await prisma.offer.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "desc" },
    include: {
      assignments: {
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              model: true,
              price: true,
            },
          },
        },
      },
    },
  });

  return result;
};

// Headline numbers for the admin offers page. "Discounted now" uses the same
// rule as the price calculation (helpers/offerUtils): offer active, assignment
// started and not ended. Assignments on deleted variants are ignored.
const getOfferStatsFromDB = async () => {
  const now = new Date();
  const liveVariant = { variant: { isDeleted: false } };

  const [activeOffers, inactiveOffers, discountedNow, startingLater, ended] =
    await Promise.all([
      prisma.offer.count({ where: { isActive: true } }),
      prisma.offer.count({ where: { isActive: false } }),
      prisma.offerAssignment.count({
        where: {
          ...liveVariant,
          offer: { isActive: true },
          startsAt: { lte: now },
          OR: [{ endsAt: null }, { endsAt: { gte: now } }],
        },
      }),
      prisma.offerAssignment.count({
        where: {
          ...liveVariant,
          offer: { isActive: true },
          startsAt: { gt: now },
        },
      }),
      prisma.offerAssignment.count({
        where: { ...liveVariant, endsAt: { lt: now } },
      }),
    ]);

  return { activeOffers, inactiveOffers, discountedNow, startingLater, ended };
};

const getSingleOfferByIdFromDB = async (offerId: string) => {
  const result = await prisma.offer.findUnique({
    where: { id: offerId },
    include: {
      assignments: {
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              model: true,
              price: true,
            },
          },
        },
      },
    },
  });

  if (!result) {
    throw new ApiError(httpStatus.NOT_FOUND, "The offer doesn't exist!");
  }

  return result;
};

const updateOfferByIdIntoDB = async (
  offerId: string,
  payload: TUpdateOffer,
) => {
  const existingOffer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { id: true },
  });

  if (!existingOffer) {
    throw new ApiError(httpStatus.NOT_FOUND, "Offer doesn't exist!");
  }

  const result = await prisma.offer.update({
    where: { id: offerId },
    data: zodToPrisma(payload),
  });

  // Recalculate because type/value may have changed
  const productIds = await getProductIdsByOfferId(offerId);
  await recalculateProductDiscountedPrice(productIds);

  return result;
};

const changeActiveStatusOfferByIdFromDB = async (
  offerId: string,
  activeStatus: boolean,
) => {
  const existingOffer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { id: true },
  });

  if (!existingOffer) {
    throw new ApiError(httpStatus.NOT_FOUND, "Offer doesn't exist!");
  }

  const productIds = await getProductIdsByOfferId(offerId);

  const result = await prisma.offer.update({
    where: { id: offerId },
    data: { isActive: activeStatus },
  });

  await recalculateProductDiscountedPrice(productIds);

  return result;
};

const deleteOfferByIdFromDB = async (offerId: string) => {
  const existingOffer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { id: true },
  });

  if (!existingOffer) {
    throw new ApiError(httpStatus.NOT_FOUND, "Offer doesn't exist!");
  }

  const productIds = await getProductIdsByOfferId(offerId);

  const result = await prisma.offer.delete({
    where: { id: offerId },
  });

  await recalculateProductDiscountedPrice(productIds);

  return result;
};

const assignOfferToVariants = async (
  offerId: string,
  payload: TAssignOffer,
) => {
  const { variantIds, startsAt, endsAt } = payload;

  // Validate offer exists and is active
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { id: true, isActive: true },
  });

  if (!offer) {
    throw new ApiError(httpStatus.NOT_FOUND, "Offer doesn't exist!");
  }

  if (!offer.isActive) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Cannot assign an inactive offer.");
  }

  // Validate all variant IDs exist
  const existingVariants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    select: { id: true, productId: true },
  });

  if (existingVariants.length !== variantIds.length) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "One or more variant IDs are invalid",
    );
  }

  // Collect affected product IDs (from old assignments + new variants)
  const currentAssignments = await prisma.offerAssignment.findMany({
    where: { variantId: { in: variantIds } },
    select: { variant: { select: { productId: true } } },
  });
  const oldProductIds = currentAssignments.map((a) => a.variant.productId);
  const newProductIds = existingVariants.map((v) => v.productId);
  const allProductIds = [...new Set([...oldProductIds, ...newProductIds])];

  // Transaction: delete old assignments for these variants, create new ones
  await prisma.$transaction(async (tx) => {
    await tx.offerAssignment.deleteMany({
      where: { variantId: { in: variantIds } },
    });

    await tx.offerAssignment.createMany({
      data: variantIds.map((variantId) => ({
        offerId,
        variantId,
        startsAt: new Date(startsAt),
        endsAt: endsAt ? new Date(endsAt) : null,
      })),
    });
  });

  await recalculateProductDiscountedPrice(allProductIds);

  // Return updated offer with assignments
  return prisma.offer.findUnique({
    where: { id: offerId },
    include: {
      assignments: {
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              model: true,
              price: true,
            },
          },
        },
      },
    },
  });
};

const unassignOfferFromVariants = async (
  offerId: string,
  payload: TUnassignOffer,
) => {
  const { variantIds } = payload;

  // Validate offer exists
  const offer = await prisma.offer.findUnique({
    where: { id: offerId },
    select: { id: true },
  });

  if (!offer) {
    throw new ApiError(httpStatus.NOT_FOUND, "Offer doesn't exist!");
  }

  // Get product IDs for recalculation before deleting
  const productIds = await getProductIdsByVariantIds(variantIds);

  await prisma.offerAssignment.deleteMany({
    where: {
      offerId,
      variantId: { in: variantIds },
    },
  });

  await recalculateProductDiscountedPrice(productIds);

  return { message: "Offer unassigned from variants successfully." };
};

// Invoked by the daily cron route: startsAt/endsAt windows open and close on
// their own with no mutation to trigger a recalc, so refresh every product
// that currently holds an offer assignment. Stateless and idempotent — no
// "last run" bookkeeping needed.
const recalculateOfferedProductDiscounts = async () => {
  const assignments = await prisma.offerAssignment.findMany({
    select: { variant: { select: { productId: true } } },
  });

  const productIds = [...new Set(assignments.map((a) => a.variant.productId))];
  await recalculateProductDiscountedPrice(productIds);

  return { productsRecalculated: productIds.length };
};

export const OfferService = {
  getOfferStatsFromDB,
  addOfferIntoDB,
  getAllOffersFromDB,
  getSingleOfferByIdFromDB,
  updateOfferByIdIntoDB,
  changeActiveStatusOfferByIdFromDB,
  deleteOfferByIdFromDB,
  assignOfferToVariants,
  unassignOfferFromVariants,
  recalculateOfferedProductDiscounts,
};
