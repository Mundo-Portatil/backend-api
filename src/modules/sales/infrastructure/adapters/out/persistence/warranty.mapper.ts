import type {
  Company,
  CreditNote,
  HardwareItem,
  Location,
  Prisma,
  ProductCatalog,
  Sale,
  User,
  WarrantyReturn,
  WarrantyReturnItem,
} from '@prisma/client';
import type { CreditNoteReasonCodeValue } from '../../../../domain/entities/credit-note.entity';
import type { ReceiptTypeValue } from '../../../../domain/entities/sale.entity';
import {
  WarrantyReturnEntity,
  type WarrantyTypeValue,
} from '../../../../domain/entities/warranty-return.entity';
import {
  WarrantyReturnItemEntity,
  type WarrantyItemDispositionValue,
  type WarrantyResolutionStatusValue,
} from '../../../../domain/entities/warranty-return-item.entity';

export type PrismaWarrantyItemWithRelations = WarrantyReturnItem & {
  catalog?: ProductCatalog | null;
  company?: Company | null;
  resolvedBy?: User | null;
  resolvedLocation?: Location | null;
  replacementLocation?: Location | null;
  replacementCompany?: Company | null;
};

export type PrismaWarrantyWithRelations = WarrantyReturn & {
  originalSale: Sale;
  replacementSale: Sale | null;
  freeTransferSale: Sale | null;
  creditNote: CreditNote | null;
  returnedHardwareItem: HardwareItem | null;
  processedBy: User;
  location: Location;
  items: PrismaWarrantyItemWithRelations[];
};

export class WarrantyMapper {
  static itemToDomain(
    raw: PrismaWarrantyItemWithRelations,
  ): WarrantyReturnItemEntity {
    return new WarrantyReturnItemEntity(
      raw.id,
      raw.warrantyReturnId,
      raw.saleItemId,
      raw.hardwareItemId,
      raw.catalogId,
      raw.companyId,
      raw.descriptionSnapshot,
      raw.serialNumberSnapshot,
      raw.quantity,
      Number(raw.unitPriceSnapshot),
      raw.isGift,
      raw.isThirdPartyPass,
      raw.disposition as WarrantyItemDispositionValue,
      raw.resolutionStatus as WarrantyResolutionStatusValue,
      raw.resolvedAt,
      raw.resolvedByUserId,
      raw.resolvedLocationId,
      raw.resolutionNotes,
      raw.replacementHardwareItemId,
      raw.replacementSerialSnapshot,
      raw.replacementLocationId,
      raw.replacementCompanyId,
      raw.createdAt,
      raw.catalog?.brand ?? null,
      raw.catalog?.model ?? null,
      raw.catalog?.sku ?? null,
      raw.company?.name ?? null,
      raw.resolvedBy?.name ?? null,
      raw.resolvedLocation?.name ?? null,
      raw.replacementLocation?.name ?? null,
      raw.replacementCompany?.name ?? null,
    );
  }

  static toDomain(raw: PrismaWarrantyWithRelations): WarrantyReturnEntity {
    const mappedItems = (raw.items ?? []).map(WarrantyMapper.itemToDomain);
    const firstSerial =
      raw.returnedHardwareItem?.serialNumber ??
      mappedItems.find((i) => i.serialNumberSnapshot)?.serialNumberSnapshot ??
      null;

    return new WarrantyReturnEntity(
      raw.id,
      raw.code,
      raw.type as WarrantyTypeValue,
      raw.originalSaleId,
      raw.replacementSaleId,
      raw.returnedHardwareItemId,
      raw.creditNoteId,
      raw.freeTransferSaleId,
      raw.reason,
      Number(raw.refundAmount),
      Number(raw.extraChargedAmount),
      raw.processedByUserId,
      raw.locationId,
      raw.createdAt,
      mappedItems,
      raw.originalSale.receiptNumber,
      raw.originalSale.receiptType as ReceiptTypeValue,
      raw.replacementSale?.receiptNumber ?? null,
      firstSerial,
      raw.creditNote?.creditNoteNumber ?? null,
      (raw.creditNote?.reasonCode as CreditNoteReasonCodeValue | undefined) ?? null,
      raw.freeTransferSale?.receiptNumber ?? null,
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
      returnedHardwareItem: entity.returnedHardwareItemId
        ? { connect: { id: entity.returnedHardwareItemId } }
        : undefined,
      creditNote: entity.creditNoteId
        ? { connect: { id: entity.creditNoteId } }
        : undefined,
      freeTransferSale: entity.freeTransferSaleId
        ? { connect: { id: entity.freeTransferSaleId } }
        : undefined,
      reason: entity.reason,
      refundAmount: entity.refundAmount,
      extraChargedAmount: entity.extraChargedAmount,
      processedBy: { connect: { id: entity.processedByUserId } },
      location: { connect: { id: entity.locationId } },
      items: {
        create: entity.items.map((item) => ({
          saleItem: { connect: { id: item.saleItemId } },
          hardwareItem: item.hardwareItemId
            ? { connect: { id: item.hardwareItemId } }
            : undefined,
          catalog: item.catalogId
            ? { connect: { id: item.catalogId } }
            : undefined,
          company: item.companyId
            ? { connect: { id: item.companyId } }
            : undefined,
          descriptionSnapshot: item.descriptionSnapshot,
          serialNumberSnapshot: item.serialNumberSnapshot,
          quantity: item.quantity,
          unitPriceSnapshot: item.unitPriceSnapshot,
          isGift: item.isGift,
          isThirdPartyPass: item.isThirdPartyPass,
          disposition: item.disposition,
          resolutionStatus: item.resolutionStatus,
          replacementHardwareItem: item.replacementHardwareItemId
            ? { connect: { id: item.replacementHardwareItemId } }
            : undefined,
          replacementSerialSnapshot: item.replacementSerialSnapshot,
          replacementLocation: item.replacementLocationId
            ? { connect: { id: item.replacementLocationId } }
            : undefined,
          replacementCompany: item.replacementCompanyId
            ? { connect: { id: item.replacementCompanyId } }
            : undefined,
        })),
      },
    };
  }
}
