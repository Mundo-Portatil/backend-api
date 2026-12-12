import type { ReceiptTypeValue, SaleStatusValue } from '../../domain/entities/sale.entity';

export interface QuerySalesDto {
  search?: string;
  companyId?: string;
  locationId?: string;
  sellerUserId?: string;
  receiptType?: ReceiptTypeValue;
  status?: SaleStatusValue;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}
