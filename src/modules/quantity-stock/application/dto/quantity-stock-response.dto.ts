export interface QuantityStockResponseDto {
  id: string;
  catalogId: string;
  catalogBrand?: string;
  catalogModel?: string;
  catalogSku?: string;
  isSerialized?: boolean;
  locationId: string;
  locationName?: string;
  companyId: string;
  companyName?: string;
  companyRuc?: string;
  quantity: number;
  costPrice: number | null;
  salePrice: number | null;
  minStockThreshold?: number;
  isLowStock?: boolean;
  createdAt?: Date;
  lastInboundAt?: Date;
  updatedAt: Date;
}
