import type { SaleStatusValue } from '../../domain/entities/sale.entity';

export interface ThirdPartyPassResponseDto {
  saleItemId: string;
  saleId: string;
  receiptNumber: string;
  saleStatus: SaleStatusValue;
  saleDate: Date;
  companyId: string;
  companyName: string;
  locationId: string;
  locationName: string;
  sellerUserId: string;
  sellerName: string;
  passOriginStore: string;
  passBrand: string;
  passModel: string;
  serialNumber: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  passAgreedCost: number | null;
  passPaid: boolean;
  passPaidAt: Date | null;
  passPaidNotes: string | null;
}
