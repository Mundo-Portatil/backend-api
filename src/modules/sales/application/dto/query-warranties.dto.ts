import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';

export interface QueryWarrantiesDto {
  type?: WarrantyTypeValue;
  locationId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}
