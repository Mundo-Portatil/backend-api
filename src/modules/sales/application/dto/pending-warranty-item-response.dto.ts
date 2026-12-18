import type {
  PendingWarrantyItemRecord,
  PendingWarrantyItemSource,
} from '../../domain/ports/out/warranty-repository.port';

export type PendingWarrantyItemResponseDto = PendingWarrantyItemRecord;

export interface ResolvedWarrantyItemResponseDto {
  source: PendingWarrantyItemSource;
  warrantyReturnItemId: string | null;
  hardwareItemId: string | null;
  serialNumber: string | null;
  catalogId: string | null;
  companyId: string | null;
  locationId: string | null;
  quantity: number;
  resolution: 'REINGRESO_STOCK' | 'DE_BAJA';
  resolutionStatus: 'REINGRESO_STOCK' | 'DE_BAJA';
  hardwareStatus: 'EN_STOCK' | 'DE_BAJA' | null;
  resolvedAt: Date;
  notes: string;
}
