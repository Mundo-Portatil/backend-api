export interface ResolveWarrantyItemCommandDto {
  resolution: 'REINGRESO_STOCK' | 'DE_BAJA';
  locationId?: string;
  notes: string;
}
