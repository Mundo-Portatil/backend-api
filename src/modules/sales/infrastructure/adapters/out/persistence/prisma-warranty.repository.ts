import { Injectable } from '@nestjs/common';
import {
  ItemStatus,
  Prisma,
  type ProductCatalog,
  WarrantyItemDisposition,
  WarrantyResolutionStatus,
  WarrantyType,
} from '@prisma/client';
import { PrismaService } from '../../../../../../shared/infrastructure/prisma/prisma.service';
import type { WarrantyReturnEntity } from '../../../../domain/entities/warranty-return.entity';
import type { WarrantyReturnItemEntity } from '../../../../domain/entities/warranty-return-item.entity';
import type {
  PendingWarrantyItemFilterOptions,
  PendingWarrantyItemRecord,
  WarrantyFilterOptions,
  WarrantyItemWithContext,
  WarrantyRepositoryPort,
} from '../../../../domain/ports/out/warranty-repository.port';
import { WarrantyMapper } from './warranty.mapper';

type PrismaClientOrTx = Prisma.TransactionClient | PrismaService;

const standardWarrantyItemIncludes = {
  catalog: true,
  company: true,
  resolvedBy: true,
  resolvedLocation: true,
  replacementLocation: true,
  replacementCompany: true,
} satisfies Prisma.WarrantyReturnItemInclude;

const standardWarrantyIncludes = {
  originalSale: true,
  replacementSale: true,
  freeTransferSale: true,
  creditNote: true,
  returnedHardwareItem: true,
  processedBy: true,
  location: true,
  items: {
    orderBy: { createdAt: 'asc' },
    include: standardWarrantyItemIncludes,
  },
} satisfies Prisma.WarrantyReturnInclude;

function buildCatalogDescription(catalog: ProductCatalog): string {
  const specs = [
    catalog.processor,
    catalog.ramCapacity,
    catalog.storageCapacity,
    catalog.gpu,
    catalog.screenSize,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim());

  const base = `${catalog.brand} ${catalog.model}`.trim();
  return specs.length > 0 ? `${base} (${specs.join(' / ')})` : base;
}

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

  async findByCreditNoteId(
    creditNoteId: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity | null> {
    const client = this.getClient(tx);
    const found = await client.warrantyReturn.findUnique({
      where: { creditNoteId },
      include: standardWarrantyIncludes,
    });
    return found ? WarrantyMapper.toDomain(found) : null;
  }

  async findAllByOriginalSaleId(
    originalSaleId: string,
    tx?: unknown,
  ): Promise<WarrantyReturnEntity[]> {
    const client = this.getClient(tx);
    const records = await client.warrantyReturn.findMany({
      where: { originalSaleId },
      orderBy: { createdAt: 'asc' },
      include: standardWarrantyIncludes,
    });
    return records.map(WarrantyMapper.toDomain);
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
        { freeTransferSale: { receiptNumber: { contains: term, mode: 'insensitive' } } },
        { creditNote: { creditNoteNumber: { contains: term, mode: 'insensitive' } } },
        { returnedHardwareItem: { serialNumber: { contains: term, mode: 'insensitive' } } },
        {
          items: {
            some: {
              OR: [
                { serialNumberSnapshot: { contains: term, mode: 'insensitive' } },
                { replacementSerialSnapshot: { contains: term, mode: 'insensitive' } },
                { descriptionSnapshot: { contains: term, mode: 'insensitive' } },
              ],
            },
          },
        },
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

  async findPendingItems(
    options?: PendingWarrantyItemFilterOptions,
  ): Promise<{ items: PendingWarrantyItemRecord[]; total: number }> {
    const status = options?.resolutionStatus ?? 'PENDIENTE';
    const page = options?.page ?? 1;
    const limit = options?.limit ?? 20;
    const skip = (page - 1) * limit;
    const search = options?.search?.trim() ?? '';

    const wriAndFilters: Prisma.WarrantyReturnItemWhereInput[] = [
      {
        disposition: WarrantyItemDisposition.EN_GARANTIA,
        resolutionStatus: status as WarrantyResolutionStatus,
      },
    ];

    if (options?.locationId) {
      if (status === 'PENDIENTE') {
        wriAndFilters.push({
          OR: [
            {
              hardwareItemId: { not: null },
              hardwareItem: { locationId: options.locationId },
            },
            {
              hardwareItemId: null,
              warrantyReturn: { locationId: options.locationId },
            },
          ],
        });
      } else {
        wriAndFilters.push({
          OR: [
            { resolvedLocationId: options.locationId },
            { warrantyReturn: { locationId: options.locationId } },
          ],
        });
      }
    }

    if (options?.companyId) {
      wriAndFilters.push({
        OR: [
          { companyId: options.companyId },
          {
            companyId: null,
            warrantyReturn: { originalSale: { companyId: options.companyId } },
          },
        ],
      });
    }

    if (search) {
      wriAndFilters.push({
        OR: [
          { descriptionSnapshot: { contains: search, mode: 'insensitive' } },
          { serialNumberSnapshot: { contains: search, mode: 'insensitive' } },
          { warrantyReturn: { code: { contains: search, mode: 'insensitive' } } },
          {
            warrantyReturn: {
              originalSale: {
                receiptNumber: { contains: search, mode: 'insensitive' },
              },
            },
          },
          { catalog: { brand: { contains: search, mode: 'insensitive' } } },
          { catalog: { model: { contains: search, mode: 'insensitive' } } },
          { catalog: { sku: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const whereWri: Prisma.WarrantyReturnItemWhereInput = {
      AND: wriAndFilters,
    };

    const wriInclude = {
      catalog: true,
      company: true,
      resolvedBy: true,
      resolvedLocation: true,
      hardwareItem: {
        include: {
          catalog: true,
          location: true,
          company: true,
        },
      },
      warrantyReturn: {
        include: {
          location: true,
          originalSale: {
            include: {
              company: true,
            },
          },
        },
      },
    } satisfies Prisma.WarrantyReturnItemInclude;

    const mapWriToRecord = (
      row: Prisma.WarrantyReturnItemGetPayload<{ include: typeof wriInclude }>,
    ): PendingWarrantyItemRecord => {
      const cat = row.catalog ?? row.hardwareItem?.catalog ?? null;
      const loc =
        status === 'PENDIENTE'
          ? (row.hardwareItem?.location ?? row.warrantyReturn.location)
          : (row.resolvedLocation ?? row.warrantyReturn.location);
      const comp =
        row.company ??
        row.hardwareItem?.company ??
        row.warrantyReturn.originalSale.company;

      return {
        source: 'WARRANTY_RETURN',
        warrantyReturnItemId: row.id,
        warrantyId: row.warrantyReturnId,
        warrantyCode: row.warrantyReturn.code,
        originalSaleId: row.warrantyReturn.originalSaleId,
        originalReceiptNumber: row.warrantyReturn.originalSale.receiptNumber,
        hardwareItemId: row.hardwareItemId,
        serialNumber:
          row.hardwareItem?.serialNumber ?? row.serialNumberSnapshot ?? null,
        catalog: cat
          ? {
              id: cat.id,
              sku: cat.sku,
              brand: cat.brand,
              model: cat.model,
              isSerialized: cat.isSerialized,
            }
          : null,
        location: loc
          ? {
              id: loc.id,
              name: loc.name,
            }
          : null,
        company: comp
          ? {
              id: comp.id,
              name: comp.name,
              ruc: comp.ruc,
            }
          : null,
        description: row.descriptionSnapshot,
        quantity: row.quantity,
        isGift: row.isGift,
        resolutionStatus: row.resolutionStatus as Exclude<
          WarrantyResolutionStatus,
          'NO_APLICA'
        >,
        resolvedAt: row.resolvedAt,
        resolvedByName: row.resolvedBy?.name ?? null,
        resolvedLocation: row.resolvedLocation
          ? {
              id: row.resolvedLocation.id,
              name: row.resolvedLocation.name,
            }
          : null,
        resolutionNotes: row.resolutionNotes,
        createdAt: row.createdAt,
      };
    };

    // Cuando el estado filtrado NO es PENDIENTE, solo aplica a warranty_return_items históricos
    if (status !== 'PENDIENTE') {
      const [records, total] = await Promise.all([
        this.prisma.warrantyReturnItem.findMany({
          where: whereWri,
          skip,
          take: limit,
          orderBy: [{ resolvedAt: 'desc' }, { createdAt: 'desc' }],
          include: wriInclude,
        }),
        this.prisma.warrantyReturnItem.count({ where: whereWri }),
      ]);

      return {
        items: records.map(mapWriToRecord),
        total,
      };
    }

    // Ajuste obligatorio #1: cuando status === 'PENDIENTE', incluir también todos los
    // HardwareItem con status = 'EN_GARANTIA' sin WarrantyReturnItem en estado 'PENDIENTE'
    const hwAndFilters: Prisma.HardwareItemWhereInput[] = [
      {
        status: ItemStatus.EN_GARANTIA,
        warrantyReturnItems: {
          none: {
            resolutionStatus: WarrantyResolutionStatus.PENDIENTE,
          },
        },
      },
    ];

    if (options?.locationId) {
      hwAndFilters.push({ locationId: options.locationId });
    }
    if (options?.companyId) {
      hwAndFilters.push({ companyId: options.companyId });
    }
    if (search) {
      const matchesDirectKeyword =
        'ingreso directo (sin venta)'.includes(search.toLowerCase());
      if (!matchesDirectKeyword) {
        hwAndFilters.push({
          OR: [
            { serialNumber: { contains: search, mode: 'insensitive' } },
            { color: { contains: search, mode: 'insensitive' } },
            { catalog: { brand: { contains: search, mode: 'insensitive' } } },
            { catalog: { model: { contains: search, mode: 'insensitive' } } },
            { catalog: { sku: { contains: search, mode: 'insensitive' } } },
          ],
        });
      }
    }

    const [wriRecords, directHwRecords] = await Promise.all([
      this.prisma.warrantyReturnItem.findMany({
        where: whereWri,
        orderBy: { createdAt: 'desc' },
        include: wriInclude,
      }),
      this.prisma.hardwareItem.findMany({
        where: { AND: hwAndFilters },
        orderBy: { updatedAt: 'desc' },
        include: {
          catalog: true,
          location: true,
          company: true,
        },
      }),
    ]);

    const mappedWri = wriRecords.map(mapWriToRecord);
    const mappedDirect: PendingWarrantyItemRecord[] = directHwRecords.map(
      (hw) => ({
        source: 'DIRECT_INVENTORY',
        warrantyReturnItemId: null,
        warrantyId: null,
        warrantyCode: null,
        originalSaleId: null,
        originalReceiptNumber: null,
        hardwareItemId: hw.id,
        serialNumber: hw.serialNumber,
        catalog: {
          id: hw.catalog.id,
          sku: hw.catalog.sku,
          brand: hw.catalog.brand,
          model: hw.catalog.model,
          isSerialized: hw.catalog.isSerialized,
        },
        location: {
          id: hw.location.id,
          name: hw.location.name,
        },
        company: {
          id: hw.company.id,
          name: hw.company.name,
          ruc: hw.company.ruc,
        },
        description: buildCatalogDescription(hw.catalog),
        quantity: 1,
        isGift: false,
        resolutionStatus: 'PENDIENTE',
        resolvedAt: null,
        resolvedByName: null,
        resolvedLocation: null,
        resolutionNotes: null,
        createdAt: hw.updatedAt,
      }),
    );

    const combined = [...mappedWri, ...mappedDirect].sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );

    return {
      items: combined.slice(skip, skip + limit),
      total: combined.length,
    };
  }

  async findWarrantyItemById(
    warrantyReturnItemId: string,
    tx?: unknown,
  ): Promise<WarrantyItemWithContext | null> {
    const client = this.getClient(tx);
    const found = await client.warrantyReturnItem.findUnique({
      where: { id: warrantyReturnItemId },
      include: {
        ...standardWarrantyItemIncludes,
        warrantyReturn: {
          include: standardWarrantyIncludes,
        },
      },
    });
    if (!found) return null;

    return {
      item: WarrantyMapper.itemToDomain(found),
      warranty: WarrantyMapper.toDomain(found.warrantyReturn),
      originalCompanyId: found.warrantyReturn.originalSale.companyId,
    };
  }

  async hasPendingWarrantyItemForHardware(
    hardwareItemId: string,
    tx?: unknown,
  ): Promise<boolean> {
    const client = this.getClient(tx);
    const count = await client.warrantyReturnItem.count({
      where: {
        hardwareItemId,
        resolutionStatus: WarrantyResolutionStatus.PENDIENTE,
      },
    });
    return count > 0;
  }

  async resolveWarrantyItem(
    item: WarrantyReturnItemEntity,
    tx?: unknown,
  ): Promise<WarrantyReturnItemEntity> {
    const client = this.getClient(tx);
    const updated = await client.warrantyReturnItem.update({
      where: { id: item.id },
      data: {
        resolutionStatus: item.resolutionStatus as WarrantyResolutionStatus,
        resolvedAt: item.resolvedAt,
        resolvedByUserId: item.resolvedByUserId,
        resolvedLocationId: item.resolvedLocationId,
        resolutionNotes: item.resolutionNotes,
      },
      include: standardWarrantyItemIncludes,
    });
    return WarrantyMapper.itemToDomain(updated);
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
