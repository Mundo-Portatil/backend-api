import { Injectable } from '@nestjs/common';
import { CreditNoteReasonCode, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import type { CreditNoteEntity } from '../../../../domain/entities/credit-note.entity';
import type {
  CreditNoteFilterOptions,
  CreditNoteRepositoryPort,
} from '../../../../domain/ports/out/credit-note-repository.port';
import { CreditNoteMapper } from './credit-note.mapper';

type PrismaClientOrTx = Prisma.TransactionClient | PrismaService;

const standardCreditNoteIncludes = {
  company: true,
  originalSale: true,
  issuedBy: true,
  warrantyReturn: {
    select: {
      id: true,
      code: true,
    },
  },
} satisfies Prisma.CreditNoteInclude;

@Injectable()
export class PrismaCreditNoteRepository implements CreditNoteRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: unknown): PrismaClientOrTx {
    return (tx as Prisma.TransactionClient) || this.prisma;
  }

  async create(
    creditNote: CreditNoteEntity,
    tx?: unknown,
  ): Promise<CreditNoteEntity> {
    const client = this.getClient(tx);
    const created = await client.creditNote.create({
      data: CreditNoteMapper.toCreatePersistence(creditNote),
      include: standardCreditNoteIncludes,
    });
    return CreditNoteMapper.toDomain(created);
  }

  async findById(id: string, tx?: unknown): Promise<CreditNoteEntity | null> {
    const client = this.getClient(tx);
    const found = await client.creditNote.findUnique({
      where: { id },
      include: standardCreditNoteIncludes,
    });
    return found ? CreditNoteMapper.toDomain(found) : null;
  }

  async findAllByOriginalSaleId(
    originalSaleId: string,
    tx?: unknown,
  ): Promise<CreditNoteEntity[]> {
    const client = this.getClient(tx);
    const records = await client.creditNote.findMany({
      where: { originalSaleId },
      orderBy: { createdAt: 'desc' },
      include: standardCreditNoteIncludes,
    });
    return records.map(CreditNoteMapper.toDomain);
  }

  async findAll(
    options?: CreditNoteFilterOptions,
  ): Promise<{ items: CreditNoteEntity[]; total: number }> {
    const where: Prisma.CreditNoteWhereInput = {};

    if (options?.companyId) {
      where.companyId = options.companyId;
    }
    if (options?.originalSaleId) {
      where.originalSaleId = options.originalSaleId;
    }
    if (options?.locationId) {
      where.originalSale = {
        locationId: options.locationId,
      };
    }
    if (options?.reasonCode) {
      where.reasonCode = options.reasonCode as CreditNoteReasonCode;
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
        { creditNoteNumber: { contains: term, mode: 'insensitive' } },
        { originalSale: { receiptNumber: { contains: term, mode: 'insensitive' } } },
        { originalSale: { customerName: { contains: term, mode: 'insensitive' } } },
        { warrantyReturn: { code: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;
    const skip = (page - 1) * limit;

    const [records, total] = await Promise.all([
      this.prisma.creditNote.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: standardCreditNoteIncludes,
      }),
      this.prisma.creditNote.count({ where }),
    ]);

    return {
      items: records.map(CreditNoteMapper.toDomain),
      total,
    };
  }

  async findNextCorrelative(
    companyId: string,
    series: string,
    tx?: unknown,
  ): Promise<number> {
    const client = this.getClient(tx);
    const agg = await client.creditNote.aggregate({
      where: { companyId, series },
      _max: { correlative: true },
    });
    return (agg._max.correlative ?? 0) + 1;
  }
}
