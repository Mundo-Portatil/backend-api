import type {
  CustomerDocTypeValue,
  PaymentBreakdownItem,
  ReceiptTypeValue,
  SaleStatusValue,
} from '../../domain/entities/sale.entity';

export interface ReceiptItemResponseDto {
  description: string;
  serialNumber: string | null;
  quantity: number;
  unitMeasure: string;
  unitPrice: number;
  subtotal: number;
  isGift: boolean;
  referenceUnitValue: number | null;
}

export interface ReceiptResponseDto {
  saleId: string;
  company: {
    id: string;
    name: string;
    ruc: string;
    address: string;
    phone: string | null;
    receiptTerms: string | null;
  };
  receiptType: ReceiptTypeValue;
  receiptTitle: string;
  receiptNumber: string;
  status: SaleStatusValue;
  issuedAt: Date;
  customer: {
    docType: CustomerDocTypeValue;
    docNumber: string | null;
    name: string;
    address: string | null;
  };
  paymentCondition: string;
  sellerName: string;
  observation: string | null;
  isFreeTransfer: boolean;
  freeTransferLegend: string | null;
  referenceSaleId: string | null;
  referenceReceiptNumber: string | null;
  items: ReceiptItemResponseDto[];
  taxableAmount: number;
  igvAmount: number;
  totalAmount: number;
  paymentBreakdown: PaymentBreakdownItem[];
  amountInWords: string;
  qrPayload: string;
  consultationUrl: string;
  termsAndConditions: string | null;
}
