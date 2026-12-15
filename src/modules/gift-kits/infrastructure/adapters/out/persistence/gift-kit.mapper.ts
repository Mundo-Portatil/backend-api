import type { ComponentCategory, GiftKit, GiftKitItem, ProductCatalog } from '@prisma/client';
import { GiftKitEntity } from '../../../../domain/entities/gift-kit.entity';
import { GiftKitItemEntity } from '../../../../domain/entities/gift-kit-item.entity';

export type GiftKitWithItemsRow = GiftKit & {
  items: Array<
    GiftKitItem & {
      catalog: ProductCatalog & {
        category: ComponentCategory;
      };
    }
  >;
};

export class GiftKitMapper {
  static toDomain(raw: GiftKitWithItemsRow): GiftKitEntity {
    const items = raw.items.map(
      (item) =>
        new GiftKitItemEntity(item.id, item.giftKitId, item.catalogId, item.quantity, {
          sku: item.catalog.sku,
          brand: item.catalog.brand,
          model: item.catalog.model,
          categoryName: item.catalog.category.name,
          processor: item.catalog.processor,
          ramCapacity: item.catalog.ramCapacity,
          storageCapacity: item.catalog.storageCapacity,
          gpu: item.catalog.gpu,
          screenSize: item.catalog.screenSize,
          isSerialized: item.catalog.isSerialized,
          catalogActive: item.catalog.active,
        }),
    );

    return new GiftKitEntity(
      raw.id,
      raw.name,
      raw.description,
      raw.active,
      raw.createdAt,
      raw.updatedAt,
      items,
    );
  }
}
