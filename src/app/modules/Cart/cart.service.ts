import httpStatus from "http-status";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { calculateDiscountedPrice } from "../../../helpers/offerUtils";
import { TCartOwner } from "./cart.interface";

// Guest carts with no activity for this long are deleted by the daily cron.
const GUEST_CART_TTL_DAYS = 30;

// { userId } and { guestId } are both unique on Cart, so an owner doubles as
// a findUnique/upsert where-clause.
const getOrCreateCart = async (owner: TCartOwner) => {
  return prisma.cart.upsert({
    where: owner,
    create: owner,
    update: {},
  });
};

const addToCartInDB = async (
  owner: TCartOwner,
  payload: { variantId: string; quantity: number },
) => {
  const { variantId, quantity } = payload;

  // Validate variant exists and is available
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId, isDeleted: false, isActive: true },
  });

  if (!variant) {
    throw new ApiError(httpStatus.NOT_FOUND, "Variant not found or unavailable");
  }

  if (variant.stock < quantity) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Insufficient stock. Only ${variant.stock} available.`,
    );
  }

  const cart = await getOrCreateCart(owner);

  // Upsert: if item exists, increment quantity; otherwise create
  const existingItem = await prisma.cartItem.findUnique({
    where: { cartId_variantId: { cartId: cart.id, variantId } },
  });

  if (existingItem) {
    const newQuantity = existingItem.quantity + quantity;

    if (variant.stock < newQuantity) {
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        `Insufficient stock. Only ${variant.stock} available.`,
      );
    }

    const result = await prisma.cartItem.update({
      where: { id: existingItem.id },
      data: { quantity: newQuantity },
    });

    return result;
  }

  const result = await prisma.cartItem.create({
    data: {
      cartId: cart.id,
      variantId,
      quantity,
    },
  });

  return result;
};

const getCartFromDB = async (owner: TCartOwner) => {
  const cart = await prisma.cart.findUnique({
    where: owner,
    include: {
      cartItems: {
        include: {
          variant: {
            select: {
              id: true,
              sku: true,
              model: true,
              colorName: true,
              colorCode: true,
              price: true,
              stock: true,
              ram: true,
              storage: true,
              processor: true,
              screenSize: true,
              condition: true,
              images: true,
              isActive: true,
              isDeleted: true,
              product: {
                select: {
                  id: true,
                  title: true,
                  slug: true,
                  thumbnail: true,
                },
              },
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
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!cart) {
    return { items: [], cartTotal: 0, totalItems: 0 };
  }

  let cartTotal = 0;
  let totalItems = 0;

  const items = cart.cartItems.map((item) => {
    const { variant } = item;
    const unitPrice = variant.price;
    const discountedPrice = calculateDiscountedPrice(
      unitPrice,
      variant.offerAssignment,
    );
    const effectivePrice = discountedPrice ?? unitPrice;
    const discount = unitPrice - effectivePrice;
    const lineTotal = effectivePrice * item.quantity;
    const isAvailable = variant.isActive && !variant.isDeleted && variant.stock >= item.quantity;

    cartTotal += lineTotal;
    totalItems += item.quantity;

    return {
      id: item.id,
      quantity: item.quantity,
      variant: {
        id: variant.id,
        sku: variant.sku,
        model: variant.model,
        colorName: variant.colorName,
        colorCode: variant.colorCode,
        ram: variant.ram,
        storage: variant.storage,
        processor: variant.processor,
        screenSize: variant.screenSize,
        condition: variant.condition,
        images: variant.images,
        stock: variant.stock,
        product: variant.product,
      },
      unitPrice,
      discountedPrice,
      discount,
      lineTotal,
      isAvailable,
    };
  });

  return {
    items,
    cartTotal: Math.round(cartTotal * 100) / 100,
    totalItems,
  };
};

const updateCartItemInDB = async (
  owner: TCartOwner,
  cartItemId: string,
  quantity: number,
) => {
  const cart = await prisma.cart.findUnique({ where: owner });

  if (!cart) {
    throw new ApiError(httpStatus.NOT_FOUND, "Cart not found");
  }

  const cartItem = await prisma.cartItem.findFirst({
    where: { id: cartItemId, cartId: cart.id },
    include: { variant: true },
  });

  if (!cartItem) {
    throw new ApiError(httpStatus.NOT_FOUND, "Cart item not found");
  }

  if (cartItem.variant.stock < quantity) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      `Insufficient stock. Only ${cartItem.variant.stock} available.`,
    );
  }

  const result = await prisma.cartItem.update({
    where: { id: cartItemId },
    data: { quantity },
  });

  return result;
};

const removeCartItemFromDB = async (
  owner: TCartOwner,
  cartItemId: string,
) => {
  const cart = await prisma.cart.findUnique({ where: owner });

  if (!cart) {
    throw new ApiError(httpStatus.NOT_FOUND, "Cart not found");
  }

  const cartItem = await prisma.cartItem.findFirst({
    where: { id: cartItemId, cartId: cart.id },
  });

  if (!cartItem) {
    throw new ApiError(httpStatus.NOT_FOUND, "Cart item not found");
  }

  await prisma.cartItem.delete({ where: { id: cartItemId } });

  return null;
};

const clearCartFromDB = async (owner: TCartOwner) => {
  const cart = await prisma.cart.findUnique({ where: owner });

  if (!cart) {
    return null;
  }

  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });

  return null;
};

/**
 * Moves a guest's cart into the user's cart after they log in, then deletes
 * the guest cart. Same variant in both: quantities are added. Everything is
 * capped at current stock; unavailable variants are dropped (the customer
 * would only have to remove them at checkout anyway). No-op when the guest
 * has no cart, so it's safe to call on every cart request.
 */
const mergeGuestCartIntoUser = async (guestId: string, userId: string) => {
  const guestCart = await prisma.cart.findUnique({
    where: { guestId },
    include: {
      cartItems: {
        include: {
          variant: { select: { stock: true, isActive: true, isDeleted: true } },
        },
      },
    },
  });
  if (!guestCart) return;

  await prisma.$transaction(async (tx) => {
    // Claim the guest cart first. If two requests race to merge it, the
    // second one's delete matches nothing and it stops here — so items are
    // never added twice.
    const claimed = await tx.cart.deleteMany({ where: { id: guestCart.id } });
    if (claimed.count === 0) return;

    const userCart = await tx.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });

    for (const item of guestCart.cartItems) {
      const { variant } = item;
      if (!variant.isActive || variant.isDeleted || variant.stock <= 0) continue;

      const existing = await tx.cartItem.findUnique({
        where: {
          cartId_variantId: { cartId: userCart.id, variantId: item.variantId },
        },
      });
      const quantity = Math.min(
        (existing?.quantity ?? 0) + item.quantity,
        variant.stock,
      );

      await tx.cartItem.upsert({
        where: {
          cartId_variantId: { cartId: userCart.id, variantId: item.variantId },
        },
        create: { cartId: userCart.id, variantId: item.variantId, quantity },
        update: { quantity },
      });
    }
  }, {
    // Right after login the layout and the page both fetch the cart, so two
    // merges routinely start together; the loser waits on the winner's row
    // lock. Prisma's 2s defaults are too tight for that over a remote DB.
    maxWait: 10_000,
    timeout: 15_000,
  });
};

/** Daily cron: deletes guest carts nobody has touched in GUEST_CART_TTL_DAYS. */
const deleteStaleGuestCarts = async () => {
  const cutoff = new Date(
    Date.now() - GUEST_CART_TTL_DAYS * 24 * 60 * 60 * 1000,
  );

  // Adding/changing items updates cart_items, not the cart row, so a cart
  // counts as active if any of its items changed recently.
  const result = await prisma.cart.deleteMany({
    where: {
      userId: null,
      updatedAt: { lt: cutoff },
      cartItems: { none: { updatedAt: { gte: cutoff } } },
    },
  });

  return { deletedGuestCarts: result.count };
};

export const CartService = {
  mergeGuestCartIntoUser,
  deleteStaleGuestCarts,
  addToCartInDB,
  getCartFromDB,
  updateCartItemInDB,
  removeCartItemFromDB,
  clearCartFromDB,
};