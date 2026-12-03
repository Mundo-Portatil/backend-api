import type { ItemStatusType } from '../../domain/entities/hardware-item.entity';

export interface CreateHardwareItemCommandDto {
  serialNumber?: string;
  catalogId: string;
  locationId: string;
  companyId: string;
  color?: string;
  parentChassisId?: string;
  purchasePrice?: number | null;
  status?: ItemStatusType;
}
