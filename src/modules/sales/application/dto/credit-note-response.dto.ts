import type {
  CreditNoteEntity,
  CreditNoteReasonCodeValue,
} from '../../domain/entities/credit-note.entity';
import type {
  CustomerDocTypeValue,
  ReceiptTypeValue,
  SunatStatusValue,
} from '../../domain/entities/sale.entity';
import { resolveCreditNoteReasonLabel } from '../../domain/services/sunat-payload.util';

export interface CreditNoteSummaryResponseDto {
  id: string;
  series: string;
  correlative: number;
  creditNoteNumber: string;
  companyId: string;
  companyName: string;
  companyRuc: string;
  originalSaleId: string;
  originalReceiptType: ReceiptTypeValue;
  originalReceiptNumber: string;
  warrantyId: string | null;
  warrantyCode: string | null;
  reasonCode: CreditNoteReasonCodeValue;
  sunatReasonCode: '06' | '07';
  reasonLabel: string;
  reasonDescription: string;
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  sunatStatus: SunatStatusValue;
  sunatHash: string | null;
  issuedByUserId: string;
  issuedByName: string;
  createdAt: Date;
}

export interface CreditNoteReceiptItemResponseDto {
  description: string;
  serialNumber: string | null;
  quantity: number;
  unitMeasure: string;
  unitPrice: number;
  subtotal: number;
}

export interface CreditNoteReceiptResponseDto {
  creditNoteId: string;
  company: {
    id: string;
    name: string;
    ruc: string;
    address: string;
    phone: string | null;
    receiptTerms: string | null;
  };
  documentTitle: string;
  series: string;
  correlative: number;
  creditNoteNumber: string;
  reasonCode: CreditNoteReasonCodeValue;
  sunatReasonCode: '06' | '07';
  reasonLabel: string;
  reasonDescription: string;
  issuedAt: Date;
  issuedByName: string;
  warrantyCode: string | null;
  originalSale: {
    id: string;
    receiptType: ReceiptTypeValue;
    receiptNumber: string;
    issuedAt: Date;
  };
  customer: {
    docType: CustomerDocTypeValue;
    docNumber: string | null;
    name: string;
    address: string | null;
  };
  items: CreditNoteReceiptItemResponseDto[];
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  amountInWords: string;
  qrPayload: string;
  consultationUrl: string;
}

export function toCreditNoteSummaryDto(
  cn: CreditNoteEntity,
): CreditNoteSummaryResponseDto {
  const { sunatCode, label } = resolveCreditNoteReasonLabel(cn.reasonCode);
  return {
    id: cn.id,
    series: cn.series,
    correlative: cn.correlative,
    creditNoteNumber: cn.creditNoteNumber,
    companyId: cn.companyId,
    companyName: cn.companyName ?? '',
    companyRuc: cn.companyRuc ?? '',
    originalSaleId: cn.originalSaleId,
    originalReceiptType: cn.originalReceiptType ?? 'BOLETA',
    originalReceiptNumber: cn.originalReceiptNumber ?? '',
    warrantyId: cn.warrantyId ?? null,
    warrantyCode: cn.warrantyCode ?? null,
    reasonCode: cn.reasonCode,
    sunatReasonCode: sunatCode,
    reasonLabel: label,
    reasonDescription: cn.reasonDescription,
    taxableAmount: cn.taxableAmount,
    igvAmount: cn.igvAmount,
    totalAmount: cn.totalAmount,
    sunatStatus: cn.sunatStatus,
    sunatHash: cn.sunatHash,
    issuedByUserId: cn.issuedByUserId,
    issuedByName: cn.issuedByName ?? '',
    createdAt: cn.createdAt,
  };
}
