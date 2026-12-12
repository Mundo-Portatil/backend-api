import type {
  HardwareItem,
  Location,
  Prisma,
  Sale,
  User,
  WarrantyReturn,
} from '@prisma/client';
import {
  WarrantyReturnEntity,
  type WarrantyTypeValue,
} from '../../../../domain/entities/warranty-return.entity';

export type PrismaWarrantyWithRelations = WarrantyReturn & {
  originalSale: Sale;
  replacementSale: Sale | null;
  returnedHardwareItem: HardwareItem;
  processedBy: User;
  location: Location;
};

export class WarrantyMapper {
  static toDomain(raw: PrismaWarrantyWithRelations): WarrantyReturnEntity {
    return new WarrantyReturnEntity(
      raw.id,
      raw.code,
      raw.type as WarrantyTypeValue,
      raw.originalSaleId,
      raw.replacementSaleId,
      raw.returnedHardwareItemId,
      raw.reason,
      Number(raw.refundAmount),
      Number(raw.extraChargedAmount),
      raw.processedByUserId,
      raw.locationId,
      raw.createdAt,
      raw.originalSale.receiptNumber,
      raw.replacementSale?.receiptNumber ?? null,
      raw.returnedHardwareItem.serialNumber,
      raw.processedBy.name,
      raw.location.name,
    );
  }

  static toCreatePersistence(
    entity: WarrantyReturnEntity,
  ): Prisma.WarrantyReturnCreateInput {
    return {
      code: entity.code,
      type: entity.type,
      originalSale: { connect: { id: entity.originalSaleId } },
      replacementSale: entity.replacementSaleId
        ? { connect: { id: entity.replacementSaleId } }
        : undefined,
      returnedHardwareItem: { connect: { id: entity.returnedHardwareItemId } },
      reason: entity.reason,
      refundAmount: entity.refundAmount,
      extraChargedAmount: entity.extraChargedAmount,
      processedBy: { connect: { id: entity.processedByUserId } },
      location: { connect: { id: entity.locationId } },
    };
  }
}
