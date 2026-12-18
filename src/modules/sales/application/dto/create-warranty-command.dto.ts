import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';
import type { WarrantyItemDispositionValue } from '../../domain/entities/warranty-return-item.entity';
import type { CreateSaleCommandDto } from './create-sale-command.dto';

export interface CreateWarrantyItemCommandDto {
  saleItemId: string;
  quantity: number;
  disposition: WarrantyItemDispositionValue;
  replacementHardwareItemId?: string;
  replacementLocationId?: string;
  replacementCompanyId?: string;
}

export interface CreateWarrantyCommandDto {
  type: WarrantyTypeValue;
  originalSaleId: string;
  reason: string;
  locationId: string;
  items: CreateWarrantyItemCommandDto[];
  replacementSale?: CreateSaleCommandDto;
}
