import httpStatus from "http-status";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { calculateDiscountedPrice } from "../../../helpers/offerUtils";

const getOrCreateCart = async (userId: string) => {
  let cart = await prisma.cart.findUnique({
    where: { userId },
  });

  if (!cart) {
    cart = await prisma.cart.create({
      data: { userId },
    });
  }

  return cart;
};

const addToCartInDB = async (
  userId: string,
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

  const cart = await getOrCreateCart(userId);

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

const getCartFromDB = async (userId: string) => {
  const cart = await prisma.cart.findUnique({
    where: { userId },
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
  userId: string,
  cartItemId: string,
  quantity: number,
) => {
  const cart = await prisma.cart.findUnique({ where: { userId } });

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

const removeCartItemFromDB = async (userId: string, cartItemId: string) => {
  const cart = await prisma.cart.findUnique({ where: { userId } });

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

const clearCartFromDB = async (userId: string) => {
  const cart = await prisma.cart.findUnique({ where: { userId } });

  if (!cart) {
    return null;
  }

  await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });

  return null;
};

export const CartService = {
  addToCartInDB,
  getCartFromDB,
  updateCartItemInDB,
  removeCartItemFromDB,
  clearCartFromDB,
};