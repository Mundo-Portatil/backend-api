import type {
  CustomerDocTypeValue,
  PaymentBreakdownItem,
  PaymentMethodValue,
  ReceiptTypeValue,
  SaleEntity,
  SaleStatusValue,
  SunatStatusValue,
} from '../../domain/entities/sale.entity';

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
  unitPrice: number;
  subtotal: number;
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
    originalSaleId: sale.originalSaleId,
    voidReason: sale.voidReason,
    voidedAt: sale.voidedAt,
    voidedByUserId: sale.voidedByUserId,
    itemsCount: sale.items.length,
    createdAt: sale.createdAt,
    updatedAt: sale.updatedAt,
  };
}

export function toSaleDetailDto(sale: SaleEntity): SaleDetailResponseDto {
  return {
    ...toSaleSummaryDto(sale),
    items: sale.items.map((item) => ({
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
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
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
  };
}
