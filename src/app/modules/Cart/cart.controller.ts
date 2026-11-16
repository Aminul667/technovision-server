import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import ApiError from "../../error/ApiErrors";
import { CartService } from "./cart.service";
import { TCartOwner } from "./cart.interface";

// The Next.js client keeps a random guest id in an httpOnly cookie and sends
// it on every cart request (it calls this API server-side, so the cookie
// itself never reaches us).
const GUEST_CART_HEADER = "x-guest-cart-id";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The cart this request acts on: the logged-in user's, otherwise the guest's.
 * The first request after login that still carries the guest id merges the
 * guest cart into the user's (later ones find nothing left to merge).
 */
const resolveCartOwner = async (req: Request): Promise<TCartOwner | null> => {
  const header = req.get(GUEST_CART_HEADER);
  const guestId = header && UUID.test(header) ? header : null;

  if (req.user) {
    if (guestId) {
      await CartService.mergeGuestCartIntoUser(guestId, req.user.id);
    }
    return { userId: req.user.id };
  }

  return guestId ? { guestId } : null;
};

const requireCartOwner = async (req: Request) => {
  const owner = await resolveCartOwner(req);
  if (!owner) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Cart session is missing.");
  }
  return owner;
};

const emptyCart = { items: [], cartTotal: 0, totalItems: 0 };

const addToCart = catchAsync(async (req: Request, res: Response) => {
  const owner = await requireCartOwner(req);
  const result = await CartService.addToCartInDB(owner, req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Item added to cart successfully!",
    data: result,
  });
});

const getCart = catchAsync(async (req: Request, res: Response) => {
  const owner = await resolveCartOwner(req);
  // A first-time visitor has no cart yet — that's just an empty cart.
  const result = owner ? await CartService.getCartFromDB(owner) : emptyCart;

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Cart retrieved successfully!",
    data: result,
  });
});

const updateCartItem = catchAsync(async (req: Request, res: Response) => {
  const owner = await requireCartOwner(req);
  const cartItemId = req.params.cartItemId as string;
  const { quantity } = req.body;
  const result = await CartService.updateCartItemInDB(
    owner,
    cartItemId,
    quantity,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Cart item updated successfully!",
    data: result,
  });
});

const removeCartItem = catchAsync(async (req: Request, res: Response) => {
  const owner = await requireCartOwner(req);
  const cartItemId = req.params.cartItemId as string;
  const result = await CartService.removeCartItemFromDB(owner, cartItemId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Cart item removed successfully!",
    data: result,
  });
});

const clearCart = catchAsync(async (req: Request, res: Response) => {
  const owner = await resolveCartOwner(req);
  const result = owner ? await CartService.clearCartFromDB(owner) : null;

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Cart cleared successfully!",
    data: result,
  });
});

export const CartController = {
  addToCart,
  getCart,
  updateCartItem,
  removeCartItem,
  clearCart,
};
