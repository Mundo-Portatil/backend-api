import type {
  CustomerDocTypeValue,
  PaymentBreakdownItem,
  PaymentMethodValue,
  ReceiptTypeValue,
} from '../../domain/entities/sale.entity';

export interface CreateSaleItemCommandDto {
  isThirdPartyPass?: boolean;
  // Producto propio
  sourceLocationId?: string;
  hardwareItemId?: string;
  catalogId?: string;
  companyId?: string;
  // Producto por pase (terceros)
  passOriginStore?: string;
  passBrand?: string;
  passModel?: string;
  serialNumber?: string;
  passAgreedCost?: number;
  // Comunes
  quantity?: number;
  unitPrice: number;
  isGift?: boolean;
  referenceUnitValue?: number;
}

export interface CreateSaleCommandDto {
  receiptType: ReceiptTypeValue;
  companyId?: string;
  locationId: string;
  sellerUserId: string;
  customerDocType?: CustomerDocTypeValue;
  customerDocNumber?: string;
  customerName?: string;
  customerAddress?: string;
  paymentMethod: PaymentMethodValue;
  paymentBreakdown?: PaymentBreakdownItem[];
  observation?: string;
  isFreeTransfer?: boolean;
  freeTransferLegend?: string;
  referenceSaleId?: string;
  items: CreateSaleItemCommandDto[];
}
