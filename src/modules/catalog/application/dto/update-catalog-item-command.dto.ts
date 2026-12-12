export interface UpdateCatalogItemCommandDto {
  sku?: string;
  brand?: string;
  model?: string;
  categoryId?: string;
  processor?: string;
  ramCapacity?: string;
  storageCapacity?: string;
  gpu?: string;
  screenSize?: string;
  isSerialized?: boolean;
  minStockThreshold?: number;
  isSecondHand?: boolean;
  active?: boolean;
}
