import type {
  Company,
  Location,
  Prisma,
  Sale,
  SaleItem,
  User,
} from '@prisma/client';
import {
  SaleEntity,
  type CustomerDocTypeValue,
  type PaymentBreakdownItem,
  type PaymentMethodValue,
  type ReceiptTypeValue,
  type SaleStatusValue,
  type SunatStatusValue,
} from '../../../../domain/entities/sale.entity';
import { SaleItemEntity } from '../../../../domain/entities/sale-item.entity';

export type PrismaSaleWithRelations = Sale & {
  company: Company;
  location: Location;
  seller: User;
  registeredBy: User;
  referenceSale?: { receiptNumber: string } | null;
  items: Array<
    SaleItem & {
      sourceLocation: Location | null;
    }
  >;
};

export type PrismaSaleItemWithSaleRelations = SaleItem & {
  sourceLocation: Location | null;
  sale: Sale & {
    company: Company;
    location: Location;
    seller: User;
  };
};

export class SaleMapper {
  static itemToDomain(
    raw: SaleItem & { sourceLocation?: Location | null },
  ): SaleItemEntity {
    return new SaleItemEntity(
      raw.id,
      raw.saleId,
      raw.sourceLocationId,
      raw.itemId,
      raw.quantityStockId,
      raw.catalogId,
      raw.descriptionSnapshot,
      raw.serialNumberSnapshot,
      raw.unitMeasure,
      raw.quantity,
      Number(raw.unitPrice),
      Number(raw.subtotal),
      raw.isGift,
      raw.isThirdPartyPass,
      raw.passOriginStore,
      raw.passBrand,
      raw.passModel,
      raw.passAgreedCost !== null && raw.passAgreedCost !== undefined
        ? Number(raw.passAgreedCost)
        : null,
      raw.passPaid,
      raw.passPaidAt,
      raw.passPaidNotes,
      raw.sourceLocation?.name ?? null,
      raw.referenceUnitValue !== null && raw.referenceUnitValue !== undefined
        ? Number(raw.referenceUnitValue)
        : null,
    );
  }

  static toDomain(raw: PrismaSaleWithRelations): SaleEntity {
    const breakdown = Array.isArray(raw.paymentBreakdown)
      ? (raw.paymentBreakdown as unknown as PaymentBreakdownItem[])
      : null;

    return new SaleEntity(
      raw.id,
      raw.receiptType as ReceiptTypeValue,
      raw.series,
      raw.correlative,
      raw.receiptNumber,
      raw.companyId,
      raw.locationId,
      raw.sellerUserId,
      raw.registeredByUserId,
      raw.customerDocType as CustomerDocTypeValue,
      raw.customerDocNumber,
      raw.customerName,
      raw.customerAddress,
      raw.paymentCondition,
      raw.observation,
      Number(raw.taxableAmount),
      Number(raw.igvAmount),
      Number(raw.totalAmount),
      raw.paymentMethod as PaymentMethodValue,
      breakdown,
      raw.status as SaleStatusValue,
      raw.sunatStatus as SunatStatusValue,
      raw.sunatHash,
      raw.originalSaleId,
      raw.voidReason,
      raw.voidedAt,
      raw.voidedByUserId,
      raw.createdAt,
      raw.updatedAt,
      raw.items.map((item) => SaleMapper.itemToDomain(item)),
      raw.company.name,
      raw.company.ruc,
      raw.company.address,
      raw.company.phone ?? null,
      raw.company.receiptTerms ?? null,
      raw.location.name,
      raw.seller.name,
      raw.registeredBy.name,
      raw.isFreeTransfer,
      raw.freeTransferLegend,
      raw.referenceSaleId,
      raw.referenceSale?.receiptNumber ?? null,
    );
  }

  static toCreatePersistence(entity: SaleEntity): Prisma.SaleCreateInput {
    return {
      receiptType: entity.receiptType,
      series: entity.series,
      correlative: entity.correlative,
      receiptNumber: entity.receiptNumber,
      company: { connect: { id: entity.companyId } },
      location: { connect: { id: entity.locationId } },
      seller: { connect: { id: entity.sellerUserId } },
      registeredBy: { connect: { id: entity.registeredByUserId } },
      customerDocType: entity.customerDocType,
      customerDocNumber: entity.customerDocNumber,
      customerName: entity.customerName,
      customerAddress: entity.customerAddress,
      paymentCondition: entity.paymentCondition,
      observation: entity.observation,
      taxableAmount: entity.taxableAmount,
      igvAmount: entity.igvAmount,
      totalAmount: entity.totalAmount,
      paymentMethod: entity.paymentMethod,
      paymentBreakdown:
        entity.paymentBreakdown !== null
          ? (entity.paymentBreakdown as unknown as Prisma.InputJsonValue)
          : undefined,
      status: entity.status,
      sunatStatus: entity.sunatStatus,
      sunatHash: entity.sunatHash,
      isFreeTransfer: entity.isFreeTransfer,
      freeTransferLegend: entity.freeTransferLegend,
      referenceSale: entity.referenceSaleId
        ? { connect: { id: entity.referenceSaleId } }
        : undefined,
      originalSale: entity.originalSaleId
        ? { connect: { id: entity.originalSaleId } }
        : undefined,
      items: {
        create: entity.items.map((item) => ({
          sourceLocationId: item.sourceLocationId,
          itemId: item.itemId,
          quantityStockId: item.quantityStockId,
          catalogId: item.catalogId,
          descriptionSnapshot: item.descriptionSnapshot,
          serialNumberSnapshot: item.serialNumberSnapshot,
          unitMeasure: item.unitMeasure,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          subtotal: item.subtotal,
          referenceUnitValue: item.referenceUnitValue,
          isGift: item.isGift,
          isThirdPartyPass: item.isThirdPartyPass,
          passOriginStore: item.passOriginStore,
          passBrand: item.passBrand,
          passModel: item.passModel,
          passAgreedCost: item.passAgreedCost,
          passPaid: item.passPaid,
          passPaidAt: item.passPaidAt,
          passPaidNotes: item.passPaidNotes,
        })),
      },
    };
  }
}
