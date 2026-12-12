import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';
import type { SaleDetailResponseDto } from './sale-response.dto';

export interface WarrantyResponseDto {
  id: string;
  code: string;
  type: WarrantyTypeValue;
  originalSaleId: string;
  originalReceiptNumber: string;
  replacementSaleId: string | null;
  replacementReceiptNumber: string | null;
  returnedHardwareItemId: string;
  returnedSerialNumber: string;
  reason: string;
  refundAmount: number;
  extraChargedAmount: number;
  processedByUserId: string;
  processedByName: string;
  locationId: string;
  locationName: string;
  createdAt: Date;
  replacementSale?: SaleDetailResponseDto | null;
}
