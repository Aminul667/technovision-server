import httpStatus from "http-status";
import { Color, Prisma } from "../../../../generated/prisma/client";
import AppError from "../../errorHelper/AppError";
import { prisma } from "../../lib/prisma";
import { IQueryParams } from "../../interfaces/query.interface";
import { QueryBuilder } from "../../utils/queryBuilder";
import { colorFilterableFields, colorSearchableFields } from "./color.constants";
import { TColor, TUpdateColor } from "./color.interface";

const addColorIntoDB = async (payload: TColor) => {
  const result = await prisma.color.create({
    data: payload,
  });

  return result;
};

const getAllColorsFromDB = async (query: IQueryParams) => {
  const queryBuilder = new QueryBuilder<Color, Prisma.ColorWhereInput>(
    prisma.color,
    { sortBy: "name", sortOrder: "asc", ...query },
    {
      searchableFields: colorSearchableFields,
      filterableFields: colorFilterableFields,
    }
  );

  const result = await queryBuilder
    .search()
    .filter()
    .paginate()
    .sort()
    .fields()
    .execute();

  return result;
};

const getColorByIdFromDB = async (colorId: string) => {
  const result = await prisma.color.findUnique({
    where: { id: colorId },
  });

  if (!result) {
    throw new AppError(httpStatus.NOT_FOUND, "Color not found");
  }

  return result;
};

const updateColorByIdIntoDB = async (
  colorId: string,
  payload: TUpdateColor
) => {
  const existingColor = await prisma.color.findUnique({
    where: { id: colorId },
  });

  if (!existingColor) {
    throw new AppError(httpStatus.NOT_FOUND, "Color not found");
  }

  const defined = Object.fromEntries(
    Object.entries(payload).filter(([, v]) => v !== undefined)
  );
  const result = await prisma.color.update({
    where: {
      id: colorId,
    },
    data: defined,
  });

  return result;
};

const deleteColorByIdFromDB = async (colorId: string) => {
  const existingColor = await prisma.color.findUnique({
    where: { id: colorId },
  });

  if (!existingColor) {
    throw new AppError(httpStatus.NOT_FOUND, "Color not found");
  }

  const result = await prisma.color.delete({
    where: { id: colorId },
  });

  return result;
};

export const ColorService = {
  addColorIntoDB,
  getAllColorsFromDB,
  getColorByIdFromDB,
  updateColorByIdIntoDB,
  deleteColorByIdFromDB,
};