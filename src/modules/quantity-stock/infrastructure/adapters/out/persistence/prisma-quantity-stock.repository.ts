import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import { QuantityStockEntity } from '../../../../domain/entities/quantity-stock.entity';
import type {
  QuantityStockFilterOptions,
  QuantityStockRepositoryPort,
  QuantityStockUpsertOptions,
  QuantityStockWithCatalog,
} from '../../../../domain/ports/out/quantity-stock-repository.port';
import { QuantityStockMapper } from './quantity-stock.mapper';

type PrismaClientOrTx = Prisma.TransactionClient | PrismaService;

@Injectable()
export class PrismaQuantityStockRepository implements QuantityStockRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: unknown): PrismaClientOrTx {
    return (tx as Prisma.TransactionClient) || this.prisma;
  }

  async save(stock: QuantityStockEntity, tx?: unknown): Promise<QuantityStockEntity> {
    const client = this.getClient(tx);
    const data = QuantityStockMapper.toPersistence(stock);
    const created = await client.quantityStock.create({
      data,
    });
    return QuantityStockMapper.toDomain(created);
  }

  async findByCatalogAndLocation(
    catalogId: string,
    locationId: string,
    tx?: unknown,
  ): Promise<QuantityStockEntity | null> {
    const client = this.getClient(tx);
    const found = await client.quantityStock.findFirst({
      where: {
        catalogId,
        locationId,
      },
    });
    return found ? QuantityStockMapper.toDomain(found) : null;
  }

  async findByCatalogLocationAndCompany(
    catalogId: string,
    locationId: string,
    companyId: string,
    tx?: unknown,
  ): Promise<QuantityStockEntity | null> {
    const client = this.getClient(tx);
    const found = await client.quantityStock.findUnique({
      where: {
        catalogId_locationId_companyId: {
          catalogId,
          locationId,
          companyId,
        },
      },
    });
    return found ? QuantityStockMapper.toDomain(found) : null;
  }

  async findById(id: string, tx?: unknown): Promise<QuantityStockEntity | null> {
    const client = this.getClient(tx);
    const found = await client.quantityStock.findUnique({
      where: { id },
    });
    return found ? QuantityStockMapper.toDomain(found) : null;
  }

  async findLatestInboundByCatalogAndLocation(
    catalogId: string,
    locationId: string,
    tx?: unknown,
  ): Promise<QuantityStockWithCatalog | null> {
    const client = this.getClient(tx);
    const record = await client.quantityStock.findFirst({
      where: { catalogId, locationId },
      orderBy: { lastInboundAt: 'desc' },
      include: {
        catalog: true,
        location: true,
        company: true,
      },
    });
    if (!record) return null;

    return {
      stock: QuantityStockMapper.toDomain(record),
      catalogBrand: record.catalog.brand,
      catalogModel: record.catalog.model,
      catalogSku: record.catalog.sku,
      isSerialized: record.catalog.isSerialized,
      minStockThreshold: record.catalog.minStockThreshold,
      locationName: record.location.name,
      companyId: record.companyId,
      companyName: record.company.name,
      companyRuc: record.company.ruc,
    };
  }

  async hasPositiveStockForCatalog(catalogId: string): Promise<boolean> {
    const count = await this.prisma.quantityStock.count({
      where: {
        catalogId,
        quantity: { gt: 0 },
      },
    });
    return count > 0;
  }

  async findAll(options?: QuantityStockFilterOptions): Promise<{ items: QuantityStockWithCatalog[]; total: number }> {
    const where: Prisma.QuantityStockWhereInput = {};

    if (options?.locationId) {
      where.locationId = options.locationId;
    }

    if (options?.catalogItemId) {
      where.catalogId = options.catalogItemId;
    }

    if (options?.categoryId) {
      where.catalog = {
        categoryId: options.categoryId,
      };
    }

    if (options?.companyId) {
      where.companyId = options.companyId;
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 50;
    const skip = (page - 1) * limit;

    const [records, total] = await Promise.all([
      this.prisma.quantityStock.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          catalog: true,
          location: true,
          company: true,
        },
      }),
      this.prisma.quantityStock.count({ where }),
    ]);

    let mapped: QuantityStockWithCatalog[] = records.map((record) => ({
      stock: QuantityStockMapper.toDomain(record),
      catalogBrand: record.catalog.brand,
      catalogModel: record.catalog.model,
      catalogSku: record.catalog.sku,
      isSerialized: record.catalog.isSerialized,
      minStockThreshold: record.catalog.minStockThreshold,
      locationName: record.location.name,
      companyId: record.companyId,
      companyName: record.company.name,
      companyRuc: record.company.ruc,
    }));

    if (options?.lowStock) {
      mapped = mapped.filter((item) => item.stock.quantity <= item.minStockThreshold);
    }

    return {
      items: mapped,
      total: options?.lowStock ? mapped.length : total,
    };
  }

  async update(stock: QuantityStockEntity, tx?: unknown): Promise<QuantityStockEntity> {
    const client = this.getClient(tx);
    const data = QuantityStockMapper.toPersistence(stock);
    const updated = await client.quantityStock.update({
      where: { id: stock.id },
      data,
    });
    return QuantityStockMapper.toDomain(updated);
  }

  async delete(id: string, tx?: unknown): Promise<void> {
    const client = this.getClient(tx);
    await client.quantityStock.delete({
      where: { id },
    });
  }

  async upsert(
    catalogId: string,
    locationId: string,
    companyId: string,
    incrementBy: number,
    costPrice?: number,
    salePrice?: number,
    tx?: unknown,
    options?: QuantityStockUpsertOptions,
  ): Promise<QuantityStockEntity> {
    const client = this.getClient(tx);
    const now = new Date();
    const upserted = await client.quantityStock.upsert({
      where: {
        catalogId_locationId_companyId: {
          catalogId,
          locationId,
          companyId,
        },
      },
      create: {
        catalogId,
        locationId,
        companyId,
        quantity: incrementBy,
        costPrice: costPrice !== undefined ? costPrice : null,
        salePrice: salePrice !== undefined ? salePrice : null,
        lastInboundAt: options?.initialLastInboundAt ?? now,
      },
      update: {
        quantity: { increment: incrementBy },
        costPrice: costPrice !== undefined ? costPrice : undefined,
        salePrice: salePrice !== undefined ? salePrice : undefined,
        ...(options?.markInbound ? { lastInboundAt: now } : {}),
      },
    });

    return QuantityStockMapper.toDomain(upserted);
  }
}
