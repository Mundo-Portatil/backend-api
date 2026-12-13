import { Inject, Injectable } from '@nestjs/common';
import { QUANTITY_STOCK_REPOSITORY } from '../../domain/ports/out/quantity-stock-repository.port';
import type {
  QuantityStockFilterOptions,
  QuantityStockRepositoryPort,
} from '../../domain/ports/out/quantity-stock-repository.port';
import type { QuantityStockResponseDto } from '../dto/quantity-stock-response.dto';

@Injectable()
export class GetQuantityStocksUseCase {
  constructor(
    @Inject(QUANTITY_STOCK_REPOSITORY)
    private readonly quantityStockRepository: QuantityStockRepositoryPort,
  ) {}

  async execute(options?: QuantityStockFilterOptions): Promise<{
    items: QuantityStockResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 50;

    const result = await this.quantityStockRepository.findAll({
      ...options,
      page,
      limit,
    });

    return {
      items: result.items.map((item) => ({
        id: item.stock.id,
        catalogId: item.stock.catalogId,
        catalogBrand: item.catalogBrand,
        catalogModel: item.catalogModel,
        catalogSku: item.catalogSku,
        catalogProcessor: item.catalogProcessor ?? null,
        catalogRamCapacity: item.catalogRamCapacity ?? null,
        catalogStorageCapacity: item.catalogStorageCapacity ?? null,
        catalogGpu: item.catalogGpu ?? null,
        catalogScreenSize: item.catalogScreenSize ?? null,
        isSerialized: item.isSerialized,
        locationId: item.stock.locationId,
        locationName: item.locationName,
        companyId: item.companyId,
        companyName: item.companyName,
        companyRuc: item.companyRuc,
        quantity: item.stock.quantity,
        purchasePrice: item.stock.purchasePrice,
        minStockThreshold: item.minStockThreshold,
        isLowStock: item.stock.quantity <= item.minStockThreshold,
        createdAt: item.stock.createdAt,
        lastInboundAt: item.stock.lastInboundAt,
        updatedAt: item.stock.updatedAt,
      })),
      total: result.total,
      page,
      limit,
    };
  }
}
