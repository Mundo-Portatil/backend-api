import type { ProductCatalog } from '@prisma/client';
import { CatalogItemEntity } from '../../../../domain/entities/catalog-item.entity';

export class CatalogMapper {
  static toDomain(raw: ProductCatalog): CatalogItemEntity {
    return new CatalogItemEntity(
      raw.id,
      raw.sku,
      raw.brand,
      raw.model,
      raw.categoryId,
      raw.processor,
      raw.ramCapacity,
      raw.storageCapacity,
      raw.gpu,
      raw.screenSize,
      raw.isSerialized,
      raw.minStockThreshold,
      raw.isSecondHand,
      raw.active,
      raw.createdAt,
      raw.description,
    );
  }

  static toPersistence(entity: CatalogItemEntity): {
    sku: string;
    brand: string;
    model: string;
    categoryId: string;
    processor: string | null;
    ramCapacity: string | null;
    storageCapacity: string | null;
    gpu: string | null;
    screenSize: string | null;
    description: string | null;
    isSerialized: boolean;
    minStockThreshold: number;
    isSecondHand: boolean;
    active: boolean;
  } {
    return {
      sku: entity.sku,
      brand: entity.brand,
      model: entity.model,
      categoryId: entity.categoryId,
      processor: entity.processor,
      ramCapacity: entity.ramCapacity,
      storageCapacity: entity.storageCapacity,
      gpu: entity.gpu,
      screenSize: entity.screenSize,
      description: entity.description,
      isSerialized: entity.isSerialized,
      minStockThreshold: entity.minStockThreshold,
      isSecondHand: entity.isSecondHand,
      active: entity.active,
    };
  }
}
