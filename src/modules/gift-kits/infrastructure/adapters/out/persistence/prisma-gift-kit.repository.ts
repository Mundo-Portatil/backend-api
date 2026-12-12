import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import { GiftKitEntity } from '../../../../domain/entities/gift-kit.entity';
import type {
  GiftKitFilterOptions,
  GiftKitRepositoryPort,
} from '../../../../domain/ports/out/gift-kit-repository.port';
import { GiftKitMapper } from './gift-kit.mapper';

type PrismaClientOrTx = Prisma.TransactionClient | PrismaService;

const GIFT_KIT_INCLUDE = {
  items: {
    include: {
      catalog: {
        include: {
          category: true,
        },
      },
    },
    orderBy: {
      catalog: {
        brand: 'asc' as const,
      },
    },
  },
};

@Injectable()
export class PrismaGiftKitRepository implements GiftKitRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private getClient(tx?: unknown): PrismaClientOrTx {
    return (tx as Prisma.TransactionClient) || this.prisma;
  }

  async create(kit: GiftKitEntity, tx?: unknown): Promise<GiftKitEntity> {
    const client = this.getClient(tx);
    const created = await client.giftKit.create({
      data: {
        name: kit.name,
        description: kit.description,
        active: kit.active,
        items: {
          create: kit.items.map((item) => ({
            catalogId: item.catalogId,
            quantity: item.quantity,
          })),
        },
      },
      include: GIFT_KIT_INCLUDE,
    });

    return GiftKitMapper.toDomain(created);
  }

  async findById(id: string, tx?: unknown): Promise<GiftKitEntity | null> {
    const client = this.getClient(tx);
    const found = await client.giftKit.findUnique({
      where: { id },
      include: GIFT_KIT_INCLUDE,
    });

    return found ? GiftKitMapper.toDomain(found) : null;
  }

  async findByNameCaseInsensitive(
    name: string,
    excludeId?: string,
    tx?: unknown,
  ): Promise<GiftKitEntity | null> {
    const client = this.getClient(tx);
    const found = await client.giftKit.findFirst({
      where: {
        name: {
          equals: name.trim(),
          mode: 'insensitive',
        },
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      include: GIFT_KIT_INCLUDE,
    });

    return found ? GiftKitMapper.toDomain(found) : null;
  }

  async findAll(options?: GiftKitFilterOptions): Promise<GiftKitEntity[]> {
    const where: Prisma.GiftKitWhereInput = {};

    if (options?.active !== undefined) {
      where.active = options.active;
    }

    if (options?.search?.trim()) {
      const term = options.search.trim();
      where.OR = [
        { name: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        {
          items: {
            some: {
              catalog: {
                OR: [
                  { brand: { contains: term, mode: 'insensitive' } },
                  { model: { contains: term, mode: 'insensitive' } },
                  { sku: { contains: term, mode: 'insensitive' } },
                ],
              },
            },
          },
        },
      ];
    }

    const orderBy: Prisma.GiftKitOrderByWithRelationInput[] =
      options?.active !== undefined
        ? [{ name: 'asc' }]
        : [{ active: 'desc' }, { name: 'asc' }];

    const rows = await this.prisma.giftKit.findMany({
      where,
      include: GIFT_KIT_INCLUDE,
      orderBy,
    });

    return rows.map((row) => GiftKitMapper.toDomain(row));
  }

  async update(
    kit: GiftKitEntity,
    replaceItems: boolean,
    tx?: unknown,
  ): Promise<GiftKitEntity> {
    const client = this.getClient(tx);

    if (replaceItems) {
      await client.giftKitItem.deleteMany({
        where: { giftKitId: kit.id },
      });
    }

    const updated = await client.giftKit.update({
      where: { id: kit.id },
      data: {
        name: kit.name,
        description: kit.description,
        active: kit.active,
        ...(replaceItems
          ? {
              items: {
                create: kit.items.map((item) => ({
                  catalogId: item.catalogId,
                  quantity: item.quantity,
                })),
              },
            }
          : {}),
      },
      include: GIFT_KIT_INCLUDE,
    });

    return GiftKitMapper.toDomain(updated);
  }
}
