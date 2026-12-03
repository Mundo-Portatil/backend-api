import type { QuantityStock } from '@prisma/client';
import { QuantityStockEntity } from '../../../../domain/entities/quantity-stock.entity';

export class QuantityStockMapper {
  static toDomain(raw: QuantityStock): QuantityStockEntity {
    return new QuantityStockEntity(
      raw.id,
      raw.catalogId,
      raw.locationId,
      raw.companyId,
      raw.quantity,
      raw.purchasePrice !== null && raw.purchasePrice !== undefined ? Number(raw.purchasePrice) : null,
      raw.updatedAt,
      raw.createdAt,
      raw.lastInboundAt,
    );
  }

  static toPersistence(entity: QuantityStockEntity): {
    catalogId: string;
    locationId: string;
    companyId: string;
    quantity: number;
    purchasePrice: number | null;
    lastInboundAt: Date;
  } {
    return {
      catalogId: entity.catalogId,
      locationId: entity.locationId,
      companyId: entity.companyId,
      quantity: entity.quantity,
      purchasePrice: entity.purchasePrice,
      lastInboundAt: entity.lastInboundAt,
    };
  }
}
