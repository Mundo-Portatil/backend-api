import type { CreditNoteReasonCodeValue } from '../../domain/entities/credit-note.entity';
import type {
  CustomerDocTypeValue,
  PaymentBreakdownItem,
  PaymentMethodValue,
  ReceiptTypeValue,
  SaleEntity,
  SaleStatusValue,
  SunatStatusValue,
} from '../../domain/entities/sale.entity';
import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';

export interface SaleItemResponseDto {
  id: string;
  sourceLocationId: string | null;
  sourceLocationName: string | null;
  itemId: string | null;
  quantityStockId: string | null;
  catalogId: string | null;
  descriptionSnapshot: string;
  serialNumberSnapshot: string | null;
  unitMeasure: string;
  quantity: number;
  returnedQuantity: number;
  remainingQuantity: number;
  unitPrice: number;
  subtotal: number;
  referenceUnitValue: number | null;
  isGift: boolean;
  isThirdPartyPass: boolean;
  passOriginStore: string | null;
  passBrand: string | null;
  passModel: string | null;
  passAgreedCost: number | null;
  passPaid: boolean;
  passPaidAt: Date | null;
  passPaidNotes: string | null;
}

export interface SaleLinkedWarrantyDto {
  id: string;
  code: string;
  type: WarrantyTypeValue;
  reason: string;
  refundAmount: number;
  extraChargedAmount: number;
  creditNoteId: string | null;
  creditNoteNumber: string | null;
  replacementSaleId: string | null;
  replacementReceiptNumber: string | null;
  freeTransferSaleId: string | null;
  freeTransferReceiptNumber: string | null;
  createdAt: Date;
}

export interface SaleLinkedCreditNoteDto {
  id: string;
  creditNoteNumber: string;
  reasonCode: CreditNoteReasonCodeValue;
  sunatReasonCode: '06' | '07';
  reasonDescription: string;
  totalAmount: number;
  createdAt: Date;
}

export interface SaleSummaryResponseDto {
  id: string;
  receiptType: ReceiptTypeValue;
  series: string;
  correlative: number;
  receiptNumber: string;
  companyId: string;
  companyName: string;
  companyRuc: string;
  locationId: string;
  locationName: string;
  sellerUserId: string;
  sellerName: string;
  registeredByUserId: string;
  registeredByName: string;
  customerDocType: CustomerDocTypeValue;
  customerDocNumber: string | null;
  customerName: string;
  customerAddress: string | null;
  paymentCondition: string;
  observation: string | null;
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethodValue;
  paymentBreakdown: PaymentBreakdownItem[] | null;
  status: SaleStatusValue;
  sunatStatus: SunatStatusValue;
  sunatHash: string | null;
  isFreeTransfer: boolean;
  freeTransferLegend: string | null;
  referenceSaleId: string | null;
  referenceReceiptNumber: string | null;
  originalSaleId: string | null;
  voidReason: string | null;
  voidedAt: Date | null;
  voidedByUserId: string | null;
  itemsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SaleDetailResponseDto extends SaleSummaryResponseDto {
  items: SaleItemResponseDto[];
  warranties: SaleLinkedWarrantyDto[];
  creditNotes: SaleLinkedCreditNoteDto[];
}

export interface SaleDetailEnrichment {
  returnedQtyMap?: Map<string, number>;
  warranties?: SaleLinkedWarrantyDto[];
  creditNotes?: SaleLinkedCreditNoteDto[];
}

export function toSaleSummaryDto(sale: SaleEntity): SaleSummaryResponseDto {
  return {
    id: sale.id,
    receiptType: sale.receiptType,
    series: sale.series,
    correlative: sale.correlative,
    receiptNumber: sale.receiptNumber,
    companyId: sale.companyId,
    companyName: sale.companyName ?? '',
    companyRuc: sale.companyRuc ?? '',
    locationId: sale.locationId,
    locationName: sale.locationName ?? '',
    sellerUserId: sale.sellerUserId,
    sellerName: sale.sellerName ?? '',
    registeredByUserId: sale.registeredByUserId,
    registeredByName: sale.registeredByName ?? '',
    customerDocType: sale.customerDocType,
    customerDocNumber: sale.customerDocNumber,
    customerName: sale.customerName,
    customerAddress: sale.customerAddress,
    paymentCondition: sale.paymentCondition,
    observation: sale.observation,
    taxableAmount: sale.taxableAmount,
    igvAmount: sale.igvAmount,
    totalAmount: sale.totalAmount,
    paymentMethod: sale.paymentMethod,
    paymentBreakdown: sale.paymentBreakdown,
    status: sale.status,
    sunatStatus: sale.sunatStatus,
    sunatHash: sale.sunatHash,
    isFreeTransfer: sale.isFreeTransfer,
    freeTransferLegend: sale.freeTransferLegend,
    referenceSaleId: sale.referenceSaleId,
    referenceReceiptNumber: sale.referenceReceiptNumber ?? null,
    originalSaleId: sale.originalSaleId,
    voidReason: sale.voidReason,
    voidedAt: sale.voidedAt,
    voidedByUserId: sale.voidedByUserId,
    itemsCount: sale.items.length,
    createdAt: sale.createdAt,
    updatedAt: sale.updatedAt,
  };
}

export function toSaleDetailDto(
  sale: SaleEntity,
  enrichment?: SaleDetailEnrichment,
): SaleDetailResponseDto {
  const returnedMap = enrichment?.returnedQtyMap;
  return {
    ...toSaleSummaryDto(sale),
    items: sale.items.map((item) => {
      const returnedQuantity = Math.min(
        item.quantity,
        returnedMap?.get(item.id) ?? 0,
      );
      const remainingQuantity = Math.max(0, item.quantity - returnedQuantity);
      return {
        id: item.id,
        sourceLocationId: item.sourceLocationId,
        sourceLocationName: item.sourceLocationName,
        itemId: item.itemId,
        quantityStockId: item.quantityStockId,
        catalogId: item.catalogId,
        descriptionSnapshot: item.descriptionSnapshot,
        serialNumberSnapshot: item.serialNumberSnapshot,
        unitMeasure: item.unitMeasure,
        quantity: item.quantity,
        returnedQuantity,
        remainingQuantity,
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
      };
    }),
    warranties: enrichment?.warranties ?? [],
    creditNotes: enrichment?.creditNotes ?? [],
  };
}
