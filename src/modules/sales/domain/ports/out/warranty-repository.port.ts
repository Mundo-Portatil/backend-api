import {
  WarrantyReturnEntity,
  WarrantyTypeValue,
} from '../../entities/warranty-return.entity';
import type {
  WarrantyResolutionStatusValue,
  WarrantyReturnItemEntity,
} from '../../entities/warranty-return-item.entity';

export const WARRANTY_REPOSITORY = Symbol('WARRANTY_REPOSITORY');

export type PendingWarrantyItemSource = 'WARRANTY_RETURN' | 'DIRECT_INVENTORY';

export interface WarrantyFilterOptions {
  type?: WarrantyTypeValue;
  locationId?: string;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface PendingWarrantyItemFilterOptions {
  resolutionStatus?: Exclude<WarrantyResolutionStatusValue, 'NO_APLICA'>;
  locationId?: string;
  companyId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PendingWarrantyItemRecord {
  source: PendingWarrantyItemSource;
  warrantyReturnItemId: string | null;
  warrantyId: string | null;
  warrantyCode: string | null;
  originalSaleId: string | null;
  originalReceiptNumber: string | null;
  hardwareItemId: string | null;
  serialNumber: string | null;
  catalog: {
    id: string;
    sku: string;
    brand: string;
    model: string;
    isSerialized: boolean;
  } | null;
  location: {
    id: string;
    name: string;
  } | null;
  company: {
    id: string;
    name: string;
    ruc: string;
  } | null;
  description: string;
  quantity: number;
  isGift: boolean;
  resolutionStatus: Exclude<WarrantyResolutionStatusValue, 'NO_APLICA'>;
  resolvedAt: Date | null;
  resolvedByName: string | null;
  resolvedLocation: {
    id: string;
    name: string;
  } | null;
  resolutionNotes: string | null;
  createdAt: Date;
}

export interface WarrantyItemWithContext {
  item: WarrantyReturnItemEntity;
  warranty: WarrantyReturnEntity;
  originalCompanyId: string;
}

export interface WarrantyRepositoryPort {
  create(warranty: WarrantyReturnEntity, tx?: unknown): Promise<WarrantyReturnEntity>;
  findById(id: string, tx?: unknown): Promise<WarrantyReturnEntity | null>;
  findByCreditNoteId(
    creditNoteId: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity | null>;
  findAllByOriginalSaleId(
    originalSaleId: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity[]>;
  findAll(
    options?: WarrantyFilterOptions,
  ): Promise<{ items: WarrantyReturnEntity[]; total: number }>;
  findPendingItems(
    options?: PendingWarrantyItemFilterOptions,
  ): Promise<{ items: PendingWarrantyItemRecord[]; total: number }>;
  findWarrantyItemById(
    warrantyReturnItemId: string,
    tx?: unknown,
  ): Promise<WarrantyItemWithContext | null>;
  hasPendingWarrantyItemForHardware(
    hardwareItemId: string,
    tx?: unknown,
  ): Promise<boolean>;
  resolveWarrantyItem(
    item: WarrantyReturnItemEntity,
    tx?: unknown,
  ): Promise<WarrantyReturnItemEntity>;
  existsByCode(code: string, tx?: unknown): Promise<boolean>;
}
