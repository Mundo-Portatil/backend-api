import type { CreditNoteReasonCodeValue } from '../../domain/entities/credit-note.entity';
import type {
  WarrantyReturnEntity,
  WarrantyTypeValue,
} from '../../domain/entities/warranty-return.entity';
import type {
  WarrantyItemDispositionValue,
  WarrantyResolutionStatusValue,
  WarrantyReturnItemEntity,
} from '../../domain/entities/warranty-return-item.entity';
import type { CreditNoteSummaryResponseDto } from './credit-note-response.dto';
import type { SaleDetailResponseDto } from './sale-response.dto';

export interface WarrantyReturnItemResponseDto {
  id: string;
  saleItemId: string;
  hardwareItemId: string | null;
  catalogId: string | null;
  catalogBrand: string | null;
  catalogModel: string | null;
  catalogSku: string | null;
  companyId: string | null;
  companyName: string | null;
  descriptionSnapshot: string;
  serialNumberSnapshot: string | null;
  quantity: number;
  unitPriceSnapshot: number;
  isGift: boolean;
  isThirdPartyPass: boolean;
  disposition: WarrantyItemDispositionValue;
  resolutionStatus: WarrantyResolutionStatusValue;
  resolvedAt: Date | null;
  resolvedByUserId: string | null;
  resolvedByName: string | null;
  resolvedLocationId: string | null;
  resolvedLocationName: string | null;
  resolutionNotes: string | null;
  replacementHardwareItemId: string | null;
  replacementSerialSnapshot: string | null;
  replacementLocationId: string | null;
  replacementLocationName: string | null;
  replacementCompanyId: string | null;
  replacementCompanyName: string | null;
  createdAt: Date;
}

export interface WarrantyResponseDto {
  id: string;
  code: string;
  type: WarrantyTypeValue;
  originalSaleId: string;
  originalReceiptNumber: string;
  replacementSaleId: string | null;
  replacementReceiptNumber: string | null;
  creditNoteId: string | null;
  creditNoteNumber: string | null;
  creditNoteReasonCode: CreditNoteReasonCodeValue | null;
  freeTransferSaleId: string | null;
  freeTransferReceiptNumber: string | null;
  returnedHardwareItemId: string | null;
  returnedSerialNumber: string | null;
  reason: string;
  refundAmount: number;
  extraChargedAmount: number;
  processedByUserId: string;
  processedByName: string;
  locationId: string;
  locationName: string;
  createdAt: Date;
  items: WarrantyReturnItemResponseDto[];
  creditNote?: CreditNoteSummaryResponseDto | null;
  replacementSale?: SaleDetailResponseDto | null;
  freeTransferSale?: SaleDetailResponseDto | null;
}

export function toWarrantyReturnItemDto(
  item: WarrantyReturnItemEntity,
): WarrantyReturnItemResponseDto {
  return {
    id: item.id,
    saleItemId: item.saleItemId,
    hardwareItemId: item.hardwareItemId,
    catalogId: item.catalogId,
    catalogBrand: item.catalogBrand ?? null,
    catalogModel: item.catalogModel ?? null,
    catalogSku: item.catalogSku ?? null,
    companyId: item.companyId,
    companyName: item.companyName ?? null,
    descriptionSnapshot: item.descriptionSnapshot,
    serialNumberSnapshot: item.serialNumberSnapshot,
    quantity: item.quantity,
    unitPriceSnapshot: item.unitPriceSnapshot,
    isGift: item.isGift,
    isThirdPartyPass: item.isThirdPartyPass,
    disposition: item.disposition,
    resolutionStatus: item.resolutionStatus,
    resolvedAt: item.resolvedAt,
    resolvedByUserId: item.resolvedByUserId,
    resolvedByName: item.resolvedByName ?? null,
    resolvedLocationId: item.resolvedLocationId,
    resolvedLocationName: item.resolvedLocationName ?? null,
    resolutionNotes: item.resolutionNotes,
    replacementHardwareItemId: item.replacementHardwareItemId,
    replacementSerialSnapshot: item.replacementSerialSnapshot,
    replacementLocationId: item.replacementLocationId,
    replacementLocationName: item.replacementLocationName ?? null,
    replacementCompanyId: item.replacementCompanyId,
    replacementCompanyName: item.replacementCompanyName ?? null,
    createdAt: item.createdAt,
  };
}

export function toWarrantyResponseDto(
  w: WarrantyReturnEntity,
  extras?: {
    creditNote?: CreditNoteSummaryResponseDto | null;
    replacementSale?: SaleDetailResponseDto | null;
    freeTransferSale?: SaleDetailResponseDto | null;
  },
): WarrantyResponseDto {
  return {
    id: w.id,
    code: w.code,
    type: w.type,
    originalSaleId: w.originalSaleId,
    originalReceiptNumber: w.originalReceiptNumber ?? '',
    replacementSaleId: w.replacementSaleId,
    replacementReceiptNumber: w.replacementReceiptNumber ?? null,
    creditNoteId: w.creditNoteId,
    creditNoteNumber: w.creditNoteNumber ?? extras?.creditNote?.creditNoteNumber ?? null,
    creditNoteReasonCode:
      w.creditNoteReasonCode ?? extras?.creditNote?.reasonCode ?? null,
    freeTransferSaleId: w.freeTransferSaleId,
    freeTransferReceiptNumber:
      w.freeTransferReceiptNumber ?? extras?.freeTransferSale?.receiptNumber ?? null,
    returnedHardwareItemId: w.returnedHardwareItemId,
    returnedSerialNumber: w.returnedSerialNumber ?? null,
    reason: w.reason,
    refundAmount: w.refundAmount,
    extraChargedAmount: w.extraChargedAmount,
    processedByUserId: w.processedByUserId,
    processedByName: w.processedByName ?? '',
    locationId: w.locationId,
    locationName: w.locationName ?? '',
    createdAt: w.createdAt,
    items: w.items.map(toWarrantyReturnItemDto),
    ...(extras?.creditNote !== undefined ? { creditNote: extras.creditNote } : {}),
    ...(extras?.replacementSale !== undefined
      ? { replacementSale: extras.replacementSale }
      : {}),
    ...(extras?.freeTransferSale !== undefined
      ? { freeTransferSale: extras.freeTransferSale }
      : {}),
  };
}
