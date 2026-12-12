import { Status } from "../../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelper/AppError";
import { TFeaturePromo, TPromo, TUpdatePromo } from "./promo.interface";
import httpStatus from "http-status";

const buildPromoData = (payload: TPromo | TUpdatePromo) => ({
  title: payload.title,
  type: payload.type,
  value: payload.value,
  icon: payload.icon,
  actionUrl: payload.actionUrl ?? null,
  startsAt: payload.startsAt ? new Date(payload.startsAt) : null,
  endsAt: payload.endsAt ? new Date(payload.endsAt) : null,
});

const addPromoIntoDB = async (payload: TPromo) => {
  const result = await prisma.promoBanner.create({
    data: buildPromoData(payload),
  });

  return result;
};

const getAllPromosFromDB = async () => {
  const result = await prisma.promoBanner.findMany({
    orderBy: { createdAt: "desc" },
  });

  return result;
};

const getFeaturedPromosFromDB = async () => {
  const now = new Date();

  const result = await prisma.promoBanner.findMany({
    where: {
      isFeatured: true,
      status: Status.ACTIVE,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      ],
    },
    orderBy: { createdAt: "desc" },
  });

  return result;
};

// Headline numbers for the admin promos page. The four buckets don't overlap,
// so they always add up to the total. "Live" uses the same date window as the
// shop (getFeaturedPromosFromDB); only featured live promos are shown there.
const getPromoStatsFromDB = async () => {
  const now = new Date();
  const started = { OR: [{ startsAt: null }, { startsAt: { lte: now } }] };
  const notEnded = { OR: [{ endsAt: null }, { endsAt: { gte: now } }] };
  const live = { status: Status.ACTIVE, AND: [started, notEnded] };

  const [total, liveCount, liveFeatured, scheduled, ended, inactive] =
    await Promise.all([
      prisma.promoBanner.count(),
      prisma.promoBanner.count({ where: live }),
      prisma.promoBanner.count({ where: { ...live, isFeatured: true } }),
      prisma.promoBanner.count({
        where: { status: Status.ACTIVE, startsAt: { gt: now } },
      }),
      prisma.promoBanner.count({ where: { endsAt: { lt: now } } }),
      prisma.promoBanner.count({
        where: { status: Status.INACTIVE, AND: [notEnded] },
      }),
    ]);

  return {
    total,
    live: liveCount,
    liveFeatured,
    scheduled,
    ended,
    inactive,
  };
};

const getSinglePromoByIdFromDB = async (promoId: string) => {
  const result = await prisma.promoBanner.findUnique({
    where: { id: promoId },
  });

  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, "The promo doesn't exist!");
  }

  return result;
};

const updatePromoByIdIntoDB = async (
  promoId: string,
  payload: TUpdatePromo,
) => {
  const existingPromo = await prisma.promoBanner.findUnique({
    where: { id: promoId },
    select: { id: true },
  });

  if (!existingPromo) {
    throw new AppError(httpStatus.NOT_FOUND, "Promo doesn't exist!");
  }

  const result = await prisma.promoBanner.update({
    where: { id: promoId },
    data: buildPromoData(payload),
  });

  return result;
};

const featurePromoByIdIntoDB = async (
  promoId: string,
  payload: TFeaturePromo,
) => {
  const { isFeatured } = payload;

  const existingPromo = await prisma.promoBanner.findUnique({
    where: { id: promoId },
    select: { id: true },
  });

  if (!existingPromo) {
    throw new AppError(httpStatus.NOT_FOUND, "Promo doesn't exist!");
  }

  // Count and update in one transaction so two concurrent requests
  // can't both slip past the two-featured limit
  const result = await prisma.$transaction(async (tx) => {
    if (isFeatured) {
      const featuredCount = await tx.promoBanner.count({
        where: { isFeatured: true, NOT: { id: promoId } },
      });

      if (featuredCount >= 2) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          "Two featured promos already exist!",
        );
      }
    }

    return tx.promoBanner.update({
      where: { id: promoId },
      data: { isFeatured },
    });
  });

  return result;
};

const changeStatusPromoByIdFromDB = async (promoId: string, status: Status) => {
  const existingPromo = await prisma.promoBanner.findUnique({
    where: { id: promoId },
    select: { id: true },
  });

  if (!existingPromo) {
    throw new AppError(httpStatus.NOT_FOUND, "Promo doesn't exist!");
  }

  const result = await prisma.promoBanner.update({
    where: { id: promoId },
    data: { status },
  });

  return result;
};

const deletePromoByIdFromDB = async (promoId: string) => {
  const existingPromo = await prisma.promoBanner.findUnique({
    where: { id: promoId },
    select: { id: true },
  });

  if (!existingPromo) {
    throw new AppError(httpStatus.NOT_FOUND, "Promo doesn't exist!");
  }

  const result = await prisma.promoBanner.delete({
    where: { id: promoId },
  });

  return result;
};

export const PromoService = {
  getPromoStatsFromDB,
  addPromoIntoDB,
  getAllPromosFromDB,
  getFeaturedPromosFromDB,
  getSinglePromoByIdFromDB,
  updatePromoByIdIntoDB,
  featurePromoByIdIntoDB,
  changeStatusPromoByIdFromDB,
  deletePromoByIdFromDB,
};
