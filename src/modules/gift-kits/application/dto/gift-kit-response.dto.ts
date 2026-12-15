import type { GiftKitEntity } from '../../domain/entities/gift-kit.entity';

export interface GiftKitItemResponseDto {
  id: string;
  catalogId: string;
  sku: string;
  brand: string;
  model: string;
  categoryName: string;
  processor?: string | null;
  ramCapacity?: string | null;
  storageCapacity?: string | null;
  gpu?: string | null;
  screenSize?: string | null;
  isSerialized: boolean;
  catalogActive: boolean;
  quantity: number;
}

export interface GiftKitResponseDto {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
  items: GiftKitItemResponseDto[];
}

export function mapGiftKitToResponse(kit: GiftKitEntity): GiftKitResponseDto {
  return {
    id: kit.id,
    name: kit.name,
    description: kit.description,
    active: kit.active,
    createdAt: kit.createdAt,
    updatedAt: kit.updatedAt,
    items: kit.items.map((item) => ({
      id: item.id,
      catalogId: item.catalogId,
      sku: item.catalogInfo?.sku ?? '',
      brand: item.catalogInfo?.brand ?? '',
      model: item.catalogInfo?.model ?? '',
      categoryName: item.catalogInfo?.categoryName ?? '',
      processor: item.catalogInfo?.processor ?? null,
      ramCapacity: item.catalogInfo?.ramCapacity ?? null,
      storageCapacity: item.catalogInfo?.storageCapacity ?? null,
      gpu: item.catalogInfo?.gpu ?? null,
      screenSize: item.catalogInfo?.screenSize ?? null,
      isSerialized: item.catalogInfo?.isSerialized ?? false,
      catalogActive: item.catalogInfo?.catalogActive ?? true,
      quantity: item.quantity,
    })),
  };
}
