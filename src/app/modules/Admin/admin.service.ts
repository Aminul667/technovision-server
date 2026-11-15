import { zodToPrisma } from "../../../helpers/zPrismaUtils";
import { prisma } from "../../../lib/prisma";
import { TCategory } from "./admin.interface";

const addCatagoryIntoDB = async (payload: TCategory) => {
  const result = await prisma.category.create({
    data: zodToPrisma(payload),
  });

  return result;
};

const addProductIntoDB = async () => {
  console.log("Add Product function");
};

export const AdminService = {
  addCatagoryIntoDB,
  addProductIntoDB,
};
