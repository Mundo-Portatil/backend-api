import { SaleEntity, ReceiptTypeValue, SaleStatusValue } from '../../entities/sale.entity';
import { SaleItemEntity } from '../../entities/sale-item.entity';

export const SALE_REPOSITORY = Symbol('SALE_REPOSITORY');

export interface SaleFilterOptions {
  search?: string;
  companyId?: string;
  locationId?: string;
  sellerUserId?: string;
  receiptType?: ReceiptTypeValue;
  status?: SaleStatusValue;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface ThirdPartyPassFilterOptions {
  paid?: boolean;
  passOriginStore?: string;
  companyId?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface ThirdPartyPassRecord {
  saleItem: SaleItemEntity;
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
}

export interface SaleItemWithSaleInfo {
  saleItem: SaleItemEntity;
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
}

export interface SaleRepositoryPort {
  create(sale: SaleEntity, tx?: unknown): Promise<SaleEntity>;
  findById(id: string, tx?: unknown): Promise<SaleEntity | null>;
  findByReceiptNumber(
    receiptNumber: string,
    companyId?: string,
    tx?: unknown,
  ): Promise<SaleEntity | null>;
  findAll(options?: SaleFilterOptions): Promise<{ items: SaleEntity[]; total: number }>;
  findNextCorrelative(companyId: string, series: string, tx?: unknown): Promise<number>;
  updateVoidStatus(sale: SaleEntity, tx?: unknown): Promise<SaleEntity>;
  updateReturnStatus(sale: SaleEntity, tx?: unknown): Promise<SaleEntity>;
  findReturnedQuantitiesBySaleId(
    saleId: string,
    tx?: unknown,
  ): Promise<Map<string, number>>;
  findThirdPartyPasses(
    options?: ThirdPartyPassFilterOptions,
  ): Promise<{ items: ThirdPartyPassRecord[]; total: number }>;
  findSaleItemById(saleItemId: string, tx?: unknown): Promise<SaleItemWithSaleInfo | null>;
  markThirdPartyPassPaid(item: SaleItemEntity, tx?: unknown): Promise<SaleItemEntity>;
}
