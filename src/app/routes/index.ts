import express from "express";
import { AdminRoutes } from "../modules/Admin/admin.routes";
import { CategoryRoutes } from "../modules/Category/category.routes";
import { BrandRoutes } from "../modules/Brand/brand.routes";
import { ColorRoutes } from "../modules/Color/color.routes";
import { ProductRoutes } from "../modules/Product/product.routes";
import { VariantRoutes } from "../modules/Variant/variant.route";
import { OfferRoutes } from "../modules/Offer/offer.route";
import { PromoRoutes } from "../modules/Promo/promo.route";
import { MediaRoutes } from "../modules/Media/media.routes";
import { MetaRoutes } from "../modules/Meta/meta.routes";
import { CartRoutes } from "../modules/Cart/cart.routes";
import { WishlistRoutes } from "../modules/Wishlist/wishlist.routes";
import { OrderRoutes } from "../modules/Order/order.routes";
import { NotificationRoutes } from "../modules/Notification/notification.routes";
import { DashboardRoutes } from "../modules/Dashboard/dashboard.routes";
import { UserRoutes } from "../modules/User/user.routers";
import { CronRoutes } from "../modules/Cron/cron.routes";
import { AdminInvitationRoutes } from "../modules/AdminInvitation/adminInvitation.routes";
import { RagRoutes } from "../modules/Rag/rag.routes";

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
