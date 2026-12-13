export interface QuantityStockResponseDto {
  id: string;
  catalogId: string;
  catalogBrand?: string;
  catalogModel?: string;
  catalogSku?: string;
  catalogProcessor?: string | null;
  catalogRamCapacity?: string | null;
  catalogStorageCapacity?: string | null;
  catalogGpu?: string | null;
  catalogScreenSize?: string | null;
  isSerialized?: boolean;
  locationId: string;
  locationName?: string;
  companyId: string;
  companyName?: string;
  companyRuc?: string;
  quantity: number;
  purchasePrice: number | null;
  minStockThreshold?: number;
  isLowStock?: boolean;
  createdAt?: Date;
  lastInboundAt?: Date;
  updatedAt: Date;
}
