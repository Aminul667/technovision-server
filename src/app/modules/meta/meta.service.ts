import status from "http-status";
import { prisma } from "../../lib/prisma";
import config from "../../config/env";
import AppError from "../../errorHelper/AppError";
import { sendEmail } from "../../utils/email";
import { TContactFormInput } from "./meta.interface";

const getFilterOptionsFromDB = async () => {
  const [categories, brands, ramValues, storageValues, processorValues, screenSizeValues, priceRange] =
    await Promise.all([
      prisma.category.findMany({
        where: { isDeleted: false },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.brand.findMany({
        where: { isDeleted: false },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.productVariant.findMany({
        where: { isDeleted: false, ram: { not: null, notIn: [""] } },
        select: { ram: true },
        distinct: ["ram"],
        orderBy: { ram: "asc" },
      }),
      prisma.productVariant.findMany({
        where: { isDeleted: false, storage: { not: null, notIn: [""] } },
        select: { storage: true },
        distinct: ["storage"],
        orderBy: { storage: "asc" },
      }),
      prisma.productVariant.findMany({
        where: { isDeleted: false, processor: { not: null, notIn: [""] } },
        select: { processor: true },
        distinct: ["processor"],
        orderBy: { processor: "asc" },
      }),
      prisma.productVariant.findMany({
        where: { isDeleted: false, screenSize: { not: null, notIn: [""] } },
        select: { screenSize: true },
        distinct: ["screenSize"],
        orderBy: { screenSize: "asc" },
      }),
      prisma.product.aggregate({
        where: { isDeleted: false },
        _min: { startingFromPrice: true },
        _max: { startingFromPrice: true },
      }),
    ]);

  return {
    categories,
    brands,
    rams: ramValues.map((v) => v.ram),
    storages: storageValues.map((v) => v.storage),
    processors: processorValues.map((v) => v.processor),
    screenSizes: screenSizeValues.map((v) => v.screenSize),
    priceRange: {
      min: priceRange._min.startingFromPrice ?? 0,
      max: priceRange._max.startingFromPrice ?? 0,
    },
  };
};

const sendContactMessage = async (payload: TContactFormInput) => {
  const recipient = config.admin.email || config.emailSender.email;

  if (!recipient) {
    throw new AppError(
      status.INTERNAL_SERVER_ERROR,
      "Contact recipient is not configured.",
    );
  }

  await sendEmail({
    to: recipient,
    // Let the admin reply straight to the sender from their inbox.
    replyTo: payload.email,
    subject: `[Contact] ${payload.subject}`,
    templateName: "contact-form",
    templateData: {
      name: payload.name,
      email: payload.email,
      subject: payload.subject,
      message: payload.message,
      appName: config.app_name,
    },
  });
};

export const MetaService = {
  getFilterOptionsFromDB,
  sendContactMessage,
};
