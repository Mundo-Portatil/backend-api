import { QuantityStockEntity } from '../../entities/quantity-stock.entity';

export const QUANTITY_STOCK_REPOSITORY = Symbol('QUANTITY_STOCK_REPOSITORY');

export interface QuantityStockFilterOptions {
  locationId?: string;
  categoryId?: string;
  catalogItemId?: string;
  companyId?: string;
  lowStock?: boolean;
  page?: number;
  limit?: number;
}

export interface QuantityStockWithCatalog {
  stock: QuantityStockEntity;
  catalogBrand: string;
  catalogModel: string;
  catalogSku: string;
  catalogProcessor?: string | null;
  catalogRamCapacity?: string | null;
  catalogStorageCapacity?: string | null;
  catalogGpu?: string | null;
  catalogScreenSize?: string | null;
  isSerialized: boolean;
  minStockThreshold: number;
  locationName: string;
  companyId: string;
  companyName: string;
  companyRuc: string;
}

export interface QuantityStockUpsertOptions {
  markInbound?: boolean;
  initialLastInboundAt?: Date;
}

export interface QuantityStockRepositoryPort {
  save(stock: QuantityStockEntity, tx?: unknown): Promise<QuantityStockEntity>;
  findByCatalogAndLocation(catalogId: string, locationId: string, tx?: unknown): Promise<QuantityStockEntity | null>;
  findByCatalogLocationAndCompany(
    catalogId: string,
    locationId: string,
    companyId: string,
    tx?: unknown,
  ): Promise<QuantityStockEntity | null>;
  findLatestInboundByCatalogAndLocation(
    catalogId: string,
    locationId: string,
    tx?: unknown,
  ): Promise<QuantityStockWithCatalog | null>;
  findById(id: string, tx?: unknown): Promise<QuantityStockEntity | null>;
  findAll(options?: QuantityStockFilterOptions): Promise<{ items: QuantityStockWithCatalog[]; total: number }>;
  hasPositiveStockForCatalog(catalogId: string): Promise<boolean>;
  update(stock: QuantityStockEntity, tx?: unknown): Promise<QuantityStockEntity>;
  delete(id: string, tx?: unknown): Promise<void>;
  upsert(
    catalogId: string,
    locationId: string,
    companyId: string,
    incrementBy: number,
    purchasePrice?: number | null,
    tx?: unknown,
    options?: QuantityStockUpsertOptions,
  ): Promise<QuantityStockEntity>;
}
