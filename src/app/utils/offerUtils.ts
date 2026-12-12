import { OfferType } from "../../../generated/prisma/client";
import { prisma } from "../lib/prisma";

type AssignmentData = {
  startsAt: Date;
  endsAt: Date | null;
  offer: {
    type: OfferType;
    value: number;
    isActive: boolean;
  };
};

export const calculateDiscountedPrice = (
  price: number,
  assignment: AssignmentData | null,
): number | null => {
  if (!assignment) return null;

  const { offer, startsAt, endsAt } = assignment;
  const now = new Date();

  if (!offer.isActive) return null;
  if (startsAt > now) return null;
  if (endsAt && endsAt < now) return null;

  let discounted: number;
  if (offer.type === "PERCENTAGE") {
    discounted = price - (price * offer.value) / 100;
  } else {
    discounted = price - offer.value;
  }

  return Math.max(0, Math.round(discounted * 100) / 100);
};

export const recalculateProductDiscountedPrice = async (
  productIds: string[],
) => {
  for (const productId of productIds) {
    const variants = await prisma.productVariant.findMany({
      where: { productId, isDeleted: false, isActive: true },
      select: {
        price: true,
        offerAssignment: {
          select: {
            startsAt: true,
            endsAt: true,
            offer: {
              select: {
                type: true,
                value: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    let lowest: {
      price: number;
      offerType: OfferType;
      offerValue: number;
    } | null = null;

    for (const variant of variants) {
      const discounted = calculateDiscountedPrice(
        variant.price,
        variant.offerAssignment,
      );
      // On a tie, the first variant found wins — the badge is arbitrary then
      if (discounted !== null && (lowest === null || discounted < lowest.price)) {
        lowest = {
          price: discounted,
          offerType: variant.offerAssignment!.offer.type,
          offerValue: variant.offerAssignment!.offer.value,
        };
      }
    }

    await prisma.product.update({
      where: { id: productId },
      data: {
        startingFromDiscountedPrice: lowest?.price ?? null,
        startingFromOfferType: lowest?.offerType ?? null,
        startingFromOfferValue: lowest?.offerValue ?? null,
      },
    });
  }
};
