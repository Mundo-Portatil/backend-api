import { Injectable } from '@nestjs/common';
import { Prisma, ReceiptType, SaleStatus } from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import type { SaleEntity } from '../../../../domain/entities/sale.entity';
import type { SaleItemEntity } from '../../../../domain/entities/sale-item.entity';
import type {
  SaleFilterOptions,
  SaleItemWithSaleInfo,
  SaleRepositoryPort,
  ThirdPartyPassFilterOptions,
  ThirdPartyPassRecord,
} from '../../../../domain/ports/out/sale-repository.port';
import { SaleMapper } from './sale.mapper';

type PrismaClientOrTx = Prisma.TransactionClient | PrismaService;

const standardSaleIncludes = {
  company: true,
  location: true,
  seller: true,
  registeredBy: true,
  referenceSale: {
    select: {
      receiptNumber: true,
    },
  },
  items: {
    include: {
      sourceLocation: true,
    },
  },
} satisfies Prisma.SaleInclude;

@Injectable()
export class PrismaSaleRepository implements SaleRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: unknown): PrismaClientOrTx {
    return (tx as Prisma.TransactionClient) || this.prisma;
  }

  async create(sale: SaleEntity, tx?: unknown): Promise<SaleEntity> {
    const client = this.getClient(tx);
    const created = await client.sale.create({
      data: SaleMapper.toCreatePersistence(sale),
      include: standardSaleIncludes,
    });
    return SaleMapper.toDomain(created);
  }

  async findById(id: string, tx?: unknown): Promise<SaleEntity | null> {
    const client = this.getClient(tx);
    const found = await client.sale.findUnique({
      where: { id },
      include: standardSaleIncludes,
    });
    return found ? SaleMapper.toDomain(found) : null;
  }

  async findByReceiptNumber(
    receiptNumber: string,
    companyId?: string,
    tx?: unknown,
  ): Promise<SaleEntity | null> {
    const client = this.getClient(tx);
    const where: Prisma.SaleWhereInput = {
      receiptNumber: receiptNumber.trim().toUpperCase(),
    };
    if (companyId) {
      where.companyId = companyId;
    }

    const found = await client.sale.findFirst({
      where,
      orderBy: { createdAt: 'desc' },
      include: standardSaleIncludes,
    });
    return found ? SaleMapper.toDomain(found) : null;
  }

  async findAll(
    options?: SaleFilterOptions,
  ): Promise<{ items: SaleEntity[]; total: number }> {
    const where: Prisma.SaleWhereInput = {};

    if (options?.companyId) {
      where.companyId = options.companyId;
    }
    if (options?.locationId) {
      where.locationId = options.locationId;
    }
    if (options?.sellerUserId) {
      where.sellerUserId = options.sellerUserId;
    }
    if (options?.receiptType) {
      where.receiptType = options.receiptType as ReceiptType;
    }
    if (options?.status) {
      where.status = options.status as SaleStatus;
    }
    if (options?.startDate || options?.endDate) {
      where.createdAt = {};
      if (options.startDate) {
        where.createdAt.gte = options.startDate;
      }
      if (options.endDate) {
        where.createdAt.lte = options.endDate;
      }
    }
    if (options?.search && options.search.trim()) {
      const term = options.search.trim();
      where.OR = [
        { receiptNumber: { contains: term, mode: 'insensitive' } },
        { customerDocNumber: { contains: term, mode: 'insensitive' } },
        { customerName: { contains: term, mode: 'insensitive' } },
        {
          items: {
            some: {
              serialNumberSnapshot: { contains: term, mode: 'insensitive' },
            },
          },
        },
      ];
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;
    const skip = (page - 1) * limit;

    const [records, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: standardSaleIncludes,
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      items: records.map(SaleMapper.toDomain),
      total,
    };
  }

  async findNextCorrelative(
    companyId: string,
    series: string,
    tx?: unknown,
  ): Promise<number> {
    const client = this.getClient(tx);
    const agg = await client.sale.aggregate({
      where: { companyId, series },
      _max: { correlative: true },
    });
    return (agg._max.correlative ?? 0) + 1;
  }

  async updateReturnStatus(sale: SaleEntity, tx?: unknown): Promise<SaleEntity> {
    const client = this.getClient(tx);
    const updated = await client.sale.update({
      where: { id: sale.id },
      data: {
        status: sale.status as SaleStatus,
        voidReason: sale.voidReason,
        voidedAt: sale.voidedAt,
        voidedByUserId: sale.voidedByUserId,
      },
      include: standardSaleIncludes,
    });
    return SaleMapper.toDomain(updated);
  }

  async updateVoidStatus(sale: SaleEntity, tx?: unknown): Promise<SaleEntity> {
    return this.updateReturnStatus(sale, tx);
  }

  async findReturnedQuantitiesBySaleId(
    saleId: string,
    tx?: unknown,
  ): Promise<Map<string, number>> {
    const client = this.getClient(tx);
    const grouped = await client.warrantyReturnItem.groupBy({
      by: ['saleItemId'],
      where: {
        saleItem: {
          saleId,
        },
      },
      _sum: {
        quantity: true,
      },
    });

    const result = new Map<string, number>();
    for (const row of grouped) {
      result.set(row.saleItemId, row._sum.quantity ?? 0);
    }
    return result;
  }

  async findThirdPartyPasses(
    options?: ThirdPartyPassFilterOptions,
  ): Promise<{ items: ThirdPartyPassRecord[]; total: number }> {
    const where: Prisma.SaleItemWhereInput = {
      isThirdPartyPass: true,
    };

    if (options?.paid !== undefined) {
      where.passPaid = options.paid;
    }
    if (options?.passOriginStore && options.passOriginStore.trim()) {
      where.passOriginStore = {
        contains: options.passOriginStore.trim(),
        mode: 'insensitive',
      };
    }

    const saleFilter: Prisma.SaleWhereInput = {};
    if (options?.companyId) {
      saleFilter.companyId = options.companyId;
    }
    if (options?.startDate || options?.endDate) {
      saleFilter.createdAt = {};
      if (options.startDate) {
        saleFilter.createdAt.gte = options.startDate;
      }
      if (options.endDate) {
        saleFilter.createdAt.lte = options.endDate;
      }
    }
    if (Object.keys(saleFilter).length > 0) {
      where.sale = saleFilter;
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;
    const skip = (page - 1) * limit;

    const [records, total] = await Promise.all([
      this.prisma.saleItem.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ passPaid: 'asc' }, { sale: { createdAt: 'desc' } }],
        include: {
          sourceLocation: true,
          sale: {
            include: {
              company: true,
              location: true,
              seller: true,
            },
          },
        },
      }),
      this.prisma.saleItem.count({ where }),
    ]);

    return {
      items: records.map((r) => ({
        saleItem: SaleMapper.itemToDomain(r),
        saleId: r.saleId,
        receiptNumber: r.sale.receiptNumber,
        saleStatus: r.sale.status,
        saleDate: r.sale.createdAt,
        companyId: r.sale.companyId,
        companyName: r.sale.company.name,
        locationId: r.sale.locationId,
        locationName: r.sale.location.name,
        sellerUserId: r.sale.sellerUserId,
        sellerName: r.sale.seller.name,
      })),
      total,
    };
  }

  async findSaleItemById(
    saleItemId: string,
    tx?: unknown,
  ): Promise<SaleItemWithSaleInfo | null> {
    const client = this.getClient(tx);
    const record = await client.saleItem.findUnique({
      where: { id: saleItemId },
      include: {
        sourceLocation: true,
        sale: {
          include: {
            company: true,
            location: true,
            seller: true,
          },
        },
      },
    });
    if (!record) return null;

    return {
      saleItem: SaleMapper.itemToDomain(record),
      saleId: record.saleId,
      receiptNumber: record.sale.receiptNumber,
      saleStatus: record.sale.status,
      saleDate: record.sale.createdAt,
      companyId: record.sale.companyId,
      companyName: record.sale.company.name,
      locationId: record.sale.locationId,
      locationName: record.sale.location.name,
      sellerUserId: record.sale.sellerUserId,
      sellerName: record.sale.seller.name,
    };
  }

  async markThirdPartyPassPaid(
    item: SaleItemEntity,
    tx?: unknown,
  ): Promise<SaleItemEntity> {
    const client = this.getClient(tx);
    const updated = await client.saleItem.update({
      where: { id: item.id },
      data: {
        passAgreedCost: item.passAgreedCost,
        passPaid: item.passPaid,
        passPaidAt: item.passPaidAt,
        passPaidNotes: item.passPaidNotes,
      },
      include: {
        sourceLocation: true,
      },
    });
    return SaleMapper.itemToDomain(updated);
  }
}
