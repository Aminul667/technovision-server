import express from "express";
import { AdminRoutes } from "../modules/admin/admin.route";
import { CategoryRoutes } from "../modules/category/category.route";
import { BrandRoutes } from "../modules/brand/brand.route";
import { ColorRoutes } from "../modules/color/color.route";
import { ProductRoutes } from "../modules/product/product.route";
import { VariantRoutes } from "../modules/variant/variant.route";
import { OfferRoutes } from "../modules/offer/offer.route";
import { PromoRoutes } from "../modules/promo/promo.route";
import { MediaRoutes } from "../modules/media/media.route";
import { MetaRoutes } from "../modules/meta/meta.route";
import { CartRoutes } from "../modules/cart/cart.route";
import { WishlistRoutes } from "../modules/wishlist/wishlist.route";
import { OrderRoutes } from "../modules/order/order.route";
import { NotificationRoutes } from "../modules/notification/notification.route";
import { DashboardRoutes } from "../modules/dashboard/dashboard.route";
import { UserRoutes } from "../modules/user/user.route";
import { CronRoutes } from "../modules/cron/cron.route";
import { AdminInvitationRoutes } from "../modules/adminInvitation/adminInvitation.route";
import { RagRoutes } from "../modules/rag/rag.route";

const router = express.Router();

const moduleRoutes = [
  {
    path: "/admin",
    route: AdminRoutes,
  },
  {
    path: "/product",
    route: ProductRoutes,
  },
  {
    path: "/category",
    route: CategoryRoutes,
  },
  {
    path: "/brand",
    route: BrandRoutes,
  },
  {
    path: "/color",
    route: ColorRoutes,
  },
  {
    path: "/variant",
    route: VariantRoutes,
  },
  {
    path: "/offer",
    route: OfferRoutes,
  },
  {
    path: "/promo",
    route: PromoRoutes,
  },
  {
    path: "/media",
    route: MediaRoutes,
  },
  {
    path: "/meta",
    route: MetaRoutes,
  },
  {
    path: "/cart",
    route: CartRoutes,
  },
  {
    path: "/wishlist",
    route: WishlistRoutes,
  },
  {
    path: "/order",
    route: OrderRoutes,
  },
  {
    path: "/notification",
    route: NotificationRoutes,
  },
  {
    path: "/dashboard",
    route: DashboardRoutes,
  },
  {
    path: "/user",
    route: UserRoutes,
  },
  {
    path: "/cron",
    route: CronRoutes,
  },
  {
    path: "/admin-invitations",
    route: AdminInvitationRoutes,
  },
  {
    path: "/assistant",
    route: RagRoutes,
  },
];

moduleRoutes.forEach((route) => router.use(route.path, route.route));

export default router;
