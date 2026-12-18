export interface QueryPendingWarrantyItemsDto {
  resolutionStatus?: 'PENDIENTE' | 'REINGRESO_STOCK' | 'DE_BAJA';
  locationId?: string;
  companyId?: string;
  search?: string;
  page?: number;
  limit?: number;
}
