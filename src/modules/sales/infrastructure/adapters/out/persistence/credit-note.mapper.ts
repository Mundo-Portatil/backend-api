import type {
  Company,
  CreditNote,
  Prisma,
  Sale,
  User,
} from '@prisma/client';
import {
  CreditNoteEntity,
  type CreditNoteReasonCodeValue,
} from '../../../../domain/entities/credit-note.entity';
import type {
  CustomerDocTypeValue,
  ReceiptTypeValue,
  SunatStatusValue,
} from '../../../../domain/entities/sale.entity';

export type PrismaCreditNoteWithRelations = CreditNote & {
  company: Company;
  originalSale: Sale;
  issuedBy: User;
  warrantyReturn?: { id: string; code: string } | null;
};

export class CreditNoteMapper {
  static toDomain(raw: PrismaCreditNoteWithRelations): CreditNoteEntity {
    return new CreditNoteEntity(
      raw.id,
      raw.series,
      raw.correlative,
      raw.creditNoteNumber,
      raw.companyId,
      raw.originalSaleId,
      raw.reasonCode as CreditNoteReasonCodeValue,
      raw.reasonDescription,
      Number(raw.taxableAmount),
      Number(raw.igvAmount),
      Number(raw.totalAmount),
      raw.sunatStatus as SunatStatusValue,
      raw.sunatHash,
      raw.issuedByUserId,
      raw.createdAt,
      raw.originalSale.receiptType as ReceiptTypeValue,
      raw.originalSale.receiptNumber,
      raw.company.name,
      raw.company.ruc,
      raw.company.address,
      raw.company.phone ?? null,
      raw.company.receiptTerms ?? null,
      raw.issuedBy.name,
      raw.originalSale.customerDocType as CustomerDocTypeValue,
      raw.originalSale.customerDocNumber,
      raw.originalSale.customerName,
      raw.originalSale.customerAddress,
      raw.originalSale.locationId,
      raw.warrantyReturn?.id ?? null,
      raw.warrantyReturn?.code ?? null,
    );
  }

  static toCreatePersistence(
    entity: CreditNoteEntity,
  ): Prisma.CreditNoteCreateInput {
    return {
      series: entity.series,
      correlative: entity.correlative,
      creditNoteNumber: entity.creditNoteNumber,
      company: { connect: { id: entity.companyId } },
      originalSale: { connect: { id: entity.originalSaleId } },
      reasonCode: entity.reasonCode,
      reasonDescription: entity.reasonDescription,
      taxableAmount: entity.taxableAmount,
      igvAmount: entity.igvAmount,
      totalAmount: entity.totalAmount,
      sunatStatus: entity.sunatStatus,
      sunatHash: entity.sunatHash,
      issuedBy: { connect: { id: entity.issuedByUserId } },
    };
  }
}
