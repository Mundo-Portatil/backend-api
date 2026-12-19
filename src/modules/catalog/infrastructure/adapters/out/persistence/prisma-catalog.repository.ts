import { Injectable } from '@nestjs/common';
import { ItemStatus, LocationType, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import { CatalogItemEntity } from '../../../../domain/entities/catalog-item.entity';
import type {
  CatalogFilterOptions,
  CatalogItemWithStockSummary,
  CatalogListItemWithStock,
  CatalogRepositoryPort,
  LocationStockDetail,
} from '../../../../domain/ports/out/catalog-repository.port';
import { CatalogMapper } from './catalog.mapper';

@Injectable()
export class PrismaCatalogRepository implements CatalogRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async save(item: CatalogItemEntity): Promise<CatalogItemEntity> {
    const data = CatalogMapper.toPersistence(item);
    const created = await this.prisma.productCatalog.create({
      data,
    });
    return CatalogMapper.toDomain(created);
  }

  async findById(id: string): Promise<CatalogItemEntity | null> {
    const found = await this.prisma.productCatalog.findUnique({
      where: { id },
    });
    return found ? CatalogMapper.toDomain(found) : null;
  }

  async findBySku(sku: string): Promise<CatalogItemEntity | null> {
    const found = await this.prisma.productCatalog.findUnique({
      where: { sku: sku.trim().toUpperCase() },
    });
    return found ? CatalogMapper.toDomain(found) : null;
  }

  async findAll(options?: CatalogFilterOptions): Promise<{ items: CatalogListItemWithStock[]; total: number }> {
    const where: Prisma.ProductCatalogWhereInput = {};

    if (options?.categoryId) {
      where.categoryId = options.categoryId;
    }

    if (options?.active !== undefined) {
      where.active = options.active;
    }

    if (options?.search) {
      const searchTerm = options.search.trim();
      where.OR = [
        { sku: { contains: searchTerm, mode: 'insensitive' } },
        { brand: { contains: searchTerm, mode: 'insensitive' } },
        { model: { contains: searchTerm, mode: 'insensitive' } },
        { processor: { contains: searchTerm, mode: 'insensitive' } },
      ];
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 50;
    const skip = (page - 1) * limit;

    const [records, total] = await Promise.all([
      this.prisma.productCatalog.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
        include: {
          category: {
            select: { name: true },
          },
        },
      }),
      this.prisma.productCatalog.count({ where }),
    ]);

    if (records.length === 0) {
      return { items: [], total };
    }

    const catalogIds = records.map((r) => r.id);

    const [stockGroups, activeLocations] = await Promise.all([
      this.prisma.quantityStock.groupBy({
        by: ['catalogId', 'locationId'],
        where: {
          catalogId: { in: catalogIds },
          location: { active: true },
        },
        _sum: { quantity: true },
      }),
      this.prisma.location.findMany({
        where: { active: true },
        select: { id: true, type: true },
      }),
    ]);

    const locationTypeById = new Map<string, LocationType>();
    for (const loc of activeLocations) {
      locationTypeById.set(loc.id, loc.type);
    }

    const stockByCatalog = new Map<
      string,
      { centralStock: number; puestosStock: number; filteredStock: number }
    >();

    for (const group of stockGroups) {
      const qty = group._sum.quantity ?? 0;
      const entry = stockByCatalog.get(group.catalogId) ?? {
        centralStock: 0,
        puestosStock: 0,
        filteredStock: 0,
      };
      const locType = locationTypeById.get(group.locationId);

      if (locType === LocationType.ALMACEN_CENTRAL) {
        entry.centralStock += qty;
      } else if (locType === LocationType.PUESTO) {
        entry.puestosStock += qty;
      }

      if (options?.locationId && group.locationId === options.locationId) {
        entry.filteredStock += qty;
      }

      stockByCatalog.set(group.catalogId, entry);
    }

    return {
      items: records.map((record) => {
        const agg = stockByCatalog.get(record.id) ?? {
          centralStock: 0,
          puestosStock: 0,
          filteredStock: 0,
        };
        const totalStock = options?.locationId
          ? agg.filteredStock
          : agg.centralStock + agg.puestosStock;

        return {
          item: CatalogMapper.toDomain(record),
          categoryName: record.category.name,
          totalStock,
          centralStock: agg.centralStock,
          puestosStock: agg.puestosStock,
        };
      }),
      total,
    };
  }

  async hasPhysicalStock(catalogId: string): Promise<boolean> {
    const [hardwareCount, positiveQuantityCount] = await Promise.all([
      this.prisma.hardwareItem.count({
        where: {
          catalogId,
          status: ItemStatus.EN_STOCK,
        },
      }),
      this.prisma.quantityStock.count({
        where: {
          catalogId,
          quantity: { gt: 0 },
        },
      }),
    ]);

    return hardwareCount > 0 || positiveQuantityCount > 0;
  }

  async findDetailWithStockSummary(id: string): Promise<CatalogItemWithStockSummary | null> {
    const [catalogItem, locations, serializedCounts] = await Promise.all([
      this.prisma.productCatalog.findUnique({
        where: { id },
        include: {
          category: true,
          quantityStocks: {
            include: { company: true },
          },
        },
      }),
      this.prisma.location.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.hardwareItem.groupBy({
        by: ['locationId'],
        where: {
          catalogId: id,
          status: ItemStatus.EN_STOCK,
        },
        _count: {
          id: true,
        },
      }),
    ]);

    if (!catalogItem) {
      return null;
    }

    const serializedCountMap = new Map<string, number>();
    if (catalogItem.isSerialized) {
      for (const group of serializedCounts) {
        serializedCountMap.set(group.locationId, group._count.id);
      }
    }

    const quantityStockSumMap = new Map<string, number>();
    const companyBreakdownMap = new Map<string, Array<{ companyId: string; companyName: string; companyRuc: string; quantity: number }>>();

    for (const q of catalogItem.quantityStocks) {
      const currentSum = quantityStockSumMap.get(q.locationId) || 0;
      quantityStockSumMap.set(q.locationId, currentSum + q.quantity);

      const list = companyBreakdownMap.get(q.locationId) || [];
      list.push({
        companyId: q.companyId,
        companyName: q.company.name,
        companyRuc: q.company.ruc,
        quantity: q.quantity,
      });
      companyBreakdownMap.set(q.locationId, list);
    }

    let totalStockOverall = 0;
    const stockSummary: LocationStockDetail[] = locations.map((loc) => {
      const serializedCount = serializedCountMap.get(loc.id) || 0;
      const quantityCount = quantityStockSumMap.get(loc.id) || 0;
      const totalAvailable = quantityCount;
      totalStockOverall += totalAvailable;
      const companyBreakdown = companyBreakdownMap.get(loc.id) || [];

      return {
        locationId: loc.id,
        locationName: loc.name,
        locationType: loc.type,
        serializedCount,
        quantityCount,
        totalAvailable,
        companyBreakdown,
      };
    });

    return {
      item: CatalogMapper.toDomain(catalogItem),
      categoryName: catalogItem.category.name,
      stockSummary,
      totalStockOverall,
    };
  }

  async update(item: CatalogItemEntity): Promise<CatalogItemEntity> {
    const data = CatalogMapper.toPersistence(item);
    const updated = await this.prisma.productCatalog.update({
      where: { id: item.id },
      data,
    });
    return CatalogMapper.toDomain(updated);
  }
}
