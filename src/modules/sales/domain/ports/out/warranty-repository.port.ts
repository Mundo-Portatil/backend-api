import { WarrantyReturnEntity, WarrantyTypeValue } from '../../entities/warranty-return.entity';

export const WARRANTY_REPOSITORY = Symbol('WARRANTY_REPOSITORY');

export interface WarrantyFilterOptions {
  type?: WarrantyTypeValue;
  locationId?: string;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface WarrantyRepositoryPort {
  create(warranty: WarrantyReturnEntity, tx?: unknown): Promise<WarrantyReturnEntity>;
  findById(id: string, tx?: unknown): Promise<WarrantyReturnEntity | null>;
  findByOriginalSaleId(
    originalSaleId: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity | null>;
  findAll(
    options?: WarrantyFilterOptions,
  ): Promise<{ items: WarrantyReturnEntity[]; total: number }>;
  existsByCode(code: string, tx?: unknown): Promise<boolean>;
}
