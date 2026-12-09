import { Injectable } from '@nestjs/common';
import { Prisma, WarrantyType } from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import type { WarrantyReturnEntity } from '../../../../domain/entities/warranty-return.entity';
import type {
  WarrantyFilterOptions,
  WarrantyRepositoryPort,
} from '../../../../domain/ports/out/warranty-repository.port';
import { WarrantyMapper } from './warranty.mapper';

type PrismaClientOrTx = Prisma.TransactionClient | PrismaService;

const standardWarrantyIncludes = {
  originalSale: true,
  replacementSale: true,
  returnedHardwareItem: true,
  processedBy: true,
  location: true,
} satisfies Prisma.WarrantyReturnInclude;

@Injectable()
export class PrismaWarrantyRepository implements WarrantyRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: unknown): PrismaClientOrTx {
    return (tx as Prisma.TransactionClient) || this.prisma;
  }

  async create(
    warranty: WarrantyReturnEntity,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity> {
    const client = this.getClient(tx);
    const created = await client.warrantyReturn.create({
      data: WarrantyMapper.toCreatePersistence(warranty),
      include: standardWarrantyIncludes,
    });
    return WarrantyMapper.toDomain(created);
  }

  async findById(
    id: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity | null> {
    const client = this.getClient(tx);
    const found = await client.warrantyReturn.findUnique({
      where: { id },
      include: standardWarrantyIncludes,
    });
    return found ? WarrantyMapper.toDomain(found) : null;
  }

  async findByOriginalSaleId(
    originalSaleId: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity | null> {
    const client = this.getClient(tx);
    const found = await client.warrantyReturn.findUnique({
      where: { originalSaleId },
      include: standardWarrantyIncludes,
    });
    return found ? WarrantyMapper.toDomain(found) : null;
  }

  async findAll(
    options?: WarrantyFilterOptions,
  ): Promise<{ items: WarrantyReturnEntity[]; total: number }> {
    const where: Prisma.WarrantyReturnWhereInput = {};

    if (options?.type) {
      where.type = options.type as WarrantyType;
    }
    if (options?.locationId) {
      where.locationId = options.locationId;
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
        { code: { contains: term, mode: 'insensitive' } },
        { originalSale: { receiptNumber: { contains: term, mode: 'insensitive' } } },
        { replacementSale: { receiptNumber: { contains: term, mode: 'insensitive' } } },
        { returnedHardwareItem: { serialNumber: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;
    const skip = (page - 1) * limit;

    const [records, total] = await Promise.all([
      this.prisma.warrantyReturn.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: standardWarrantyIncludes,
      }),
      this.prisma.warrantyReturn.count({ where }),
    ]);

    return {
      items: records.map(WarrantyMapper.toDomain),
      total,
    };
  }

  async existsByCode(code: string, tx?: unknown): Promise<boolean> {
    const client = this.getClient(tx);
    const found = await client.warrantyReturn.findUnique({
      where: { code },
      select: { id: true },
    });
    return Boolean(found);
  }
}
