import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';
import type { CreateSaleCommandDto } from './create-sale-command.dto';

export interface CreateWarrantyCommandDto {
  type: WarrantyTypeValue;
  originalSaleId: string;
  returnedHardwareItemId: string;
  reason: string;
  locationId: string;
  restockSaleItemIds?: string[];
  replacementSale?: CreateSaleCommandDto;
}
