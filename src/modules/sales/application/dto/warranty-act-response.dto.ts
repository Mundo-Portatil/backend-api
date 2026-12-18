import type { CreditNoteReasonCodeValue } from '../../domain/entities/credit-note.entity';
import type {
  CustomerDocTypeValue,
  ReceiptTypeValue,
} from '../../domain/entities/sale.entity';
import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';
import type { WarrantyItemDispositionValue } from '../../domain/entities/warranty-return-item.entity';

export interface WarrantyActReceivedItemDto {
  description: string;
  serialNumber: string | null;
  quantity: number;
  unitPrice: number;
  isGift: boolean;
  disposition: WarrantyItemDispositionValue;
  dispositionLabel: string;
}

export interface WarrantyActDeliveredItemDto {
  description: string;
  serialNumber: string | null;
  quantity: number;
  unitPrice: number;
  isGift: boolean;
  referenceUnitValue: number | null;
  sourceLocationName: string | null;
}

export interface WarrantyActResponseDto {
  warrantyId: string;
  code: string;
  documentTitle: string;
  type: WarrantyTypeValue;
  typeLabel: string;
  issuedAt: Date;
  reason: string;
  processedByName: string;
  receptionLocationName: string;
  company: {
    id: string;
    name: string;
    ruc: string;
    address: string;
    phone: string | null;
  };
  customer: {
    docType: CustomerDocTypeValue;
    docNumber: string | null;
    name: string;
    address: string | null;
  };
  originalSale: {
    id: string;
    receiptType: ReceiptTypeValue;
    receiptNumber: string;
    issuedAt: Date;
    totalAmount: number;
  };
  receivedItems: WarrantyActReceivedItemDto[];
  deliveredItems: WarrantyActDeliveredItemDto[];
  financialSummary: {
    returnedPaidAmount: number;
    replacementTotalAmount: number;
    refundAmount: number;
    extraChargedAmount: number;
  };
  linkedDocuments: {
    creditNoteId: string | null;
    creditNoteNumber: string | null;
    creditNoteReasonCode: CreditNoteReasonCodeValue | null;
    replacementSaleId: string | null;
    replacementReceiptNumber: string | null;
    freeTransferSaleId: string | null;
    freeTransferReceiptNumber: string | null;
  };
}
