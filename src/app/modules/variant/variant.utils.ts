import { OfferType } from "../../../../generated/prisma/client";
import { calculateDiscountedPrice } from "../../../helpers/offerUtils";

export const variantWithOfferInclude = {
  product: {
    select: {
      id: true,
      title: true,
    },
  },
  offerAssignment: {
    select: {
      startsAt: true,
      endsAt: true,
      offer: {
        select: {
          id: true,
          name: true,
          type: true,
          value: true,
          isActive: true,
        },
      },
    },
  },
} as const;

export const mapVariantWithOffer = <
  T extends {
    price: number;
    offerAssignment: {
      startsAt: Date;
      endsAt: Date | null;
      offer: {
        id: string;
        name: string;
        type: OfferType;
        value: number;
        isActive: boolean;
      };
    } | null;
  },
>({
  offerAssignment,
  ...variant
}: T) => ({
  ...variant,
  discountedPrice: calculateDiscountedPrice(variant.price, offerAssignment),
  offer: offerAssignment
    ? {
        id: offerAssignment.offer.id,
        name: offerAssignment.offer.name,
        type: offerAssignment.offer.type,
        value: offerAssignment.offer.value,
        startsAt: offerAssignment.startsAt,
        endsAt: offerAssignment.endsAt,
      }
    : null,
});
