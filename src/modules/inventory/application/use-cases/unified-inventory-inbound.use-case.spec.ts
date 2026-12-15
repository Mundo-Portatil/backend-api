import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UnifiedInventoryInboundUseCase } from './unified-inventory-inbound.use-case';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { LocationType } from '@prisma/client';

describe('UnifiedInventoryInboundUseCase', () => {
  let useCase: UnifiedInventoryInboundUseCase;
  let mockCatalogRepository: any;
  let mockLocationRepository: any;
  let mockQuantityStockRepository: any;
  let mockHardwareItemRepository: any;
  let mockCompanyRepository: any;
  let mockTransactionManager: any;
  let mockAuditLogPort: any;

  beforeEach(() => {
    mockCatalogRepository = {
      findById: jest.fn(),
    };

    mockLocationRepository = {
      findAll: jest.fn().mockResolvedValue([
        new LocationEntity('loc-central', 'Almacén Central', LocationType.ALMACEN_CENTRAL, true, new Date()),
        new LocationEntity('loc-puesto-1', 'Puesto 102', LocationType.PUESTO, true, new Date()),
      ]),
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'loc-central') {
          return new LocationEntity('loc-central', 'Almacén Central', LocationType.ALMACEN_CENTRAL, true, new Date());
        }
        if (id === 'loc-puesto-1') {
          return new LocationEntity('loc-puesto-1', 'Puesto 102', LocationType.PUESTO, true, new Date());
        }
        if (id === 'loc-inactive') {
          return new LocationEntity('loc-inactive', 'Puesto Cerrado', LocationType.PUESTO, false, new Date());
        }
        return null;
      }),
    };

    mockQuantityStockRepository = {
      upsert: jest.fn().mockImplementation(async (catId: any, locId: any, compId: any, qty: any) => ({
        id: 'qs-1',
        catalogId: catId,
        locationId: locId,
        companyId: compId,
        quantity: qty,
      })),
    };

    mockHardwareItemRepository = {
      findExistingSerials: jest.fn().mockResolvedValue([]),
      save: jest.fn().mockImplementation(async (item: any) => item),
    };

    mockCompanyRepository = {
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'comp-a') {
          return new CompanyEntity('comp-a', 'Empresa A', '20601111111', 'Dir A', true, new Date(), new Date());
        }
        if (id === 'comp-b') {
          return new CompanyEntity('comp-b', 'Empresa B', '20602222222', 'Dir B', true, new Date(), new Date());
        }
        if (id === 'comp-inactive') {
          return new CompanyEntity('comp-inactive', 'Empresa Inactiva', '20603333333', 'Dir C', false, new Date(), new Date());
        }
        return null;
      }),
    };

    mockTransactionManager = {
      runInTransaction: jest.fn().mockImplementation(async (cb: any) => cb({})),
    };

    mockAuditLogPort = {
      record: jest.fn().mockImplementation(async () => {}),
    };

    useCase = new UnifiedInventoryInboundUseCase(
      mockCatalogRepository,
      mockLocationRepository,
      mockQuantityStockRepository,
      mockHardwareItemRepository,
      mockCompanyRepository,
      mockTransactionManager,
      mockAuditLogPort,
    );
  });

  it('debe registrar un ingreso serializado dividiendo cantidades por empresa y guardando colores', async () => {
    const catalog = CatalogItemEntity.create({
      sku: 'LP-ACER-A515',
      brand: 'Acer',
      model: 'Aspire 5',
      categoryId: 'cat-laptop',
      isSerialized: true,
      minStockThreshold: 2,
      isSecondHand: false,
      active: true,
    });
    mockCatalogRepository.findById.mockResolvedValue(catalog);

    const result = await useCase.execute({
      items: [
        {
          catalogId: catalog.id,
          quantity: 3,
          hasSerialNumbers: true,
          serialEntries: [
            { serialNumber: 'SN-001', color: 'Negro', companyId: 'comp-a' },
            { serialNumber: 'SN-002', color: 'Plata', companyId: 'comp-a' },
            { serialNumber: 'SN-003', color: 'Negro', companyId: 'comp-b' },
          ],
        },
      ],
    });

    expect(result.totalUnits).toBe(3);
    expect(result.results[0].serialsCreated).toEqual(['SN-001', 'SN-002', 'SN-003']);

    // Verifica que HardwareItem se haya guardado con color y companyId
    expect(mockHardwareItemRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        serialNumber: 'SN-001',
        color: 'Negro',
        companyId: 'comp-a',
      }),
      expect.anything(),
    );

    expect(mockHardwareItemRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        serialNumber: 'SN-003',
        color: 'Negro',
        companyId: 'comp-b',
      }),
      expect.anything(),
    );

    // Verifica que QuantityStock se haya incrementado en 2 para comp-a y en 1 para comp-b con markInbound: true
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      catalog.id,
      'loc-central',
      'comp-a',
      2,
      null,
      expect.anything(),
      { markInbound: true },
    );

    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      catalog.id,
      'loc-central',
      'comp-b',
      1,
      null,
      expect.anything(),
      { markInbound: true },
    );
  });

  it('debe registrar un ingreso cuantitativo exigiendo companyId', async () => {
    const catalog = CatalogItemEntity.create({
      sku: 'MO-LOGI-G203',
      brand: 'Logitech',
      model: 'G203 Lightsync',
      categoryId: 'cat-mouse',
      isSerialized: false,
      minStockThreshold: 5,
      isSecondHand: false,
      active: true,
    });
    mockCatalogRepository.findById.mockResolvedValue(catalog);

    const result = await useCase.execute({
      items: [
        {
          catalogId: catalog.id,
          quantity: 15,
          hasSerialNumbers: false,
          companyId: 'comp-a',
          purchasePrice: 50,
        },
      ],
    });

    expect(result.totalUnits).toBe(15);
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      catalog.id,
      'loc-central',
      'comp-a',
      15,
      50,
      expect.anything(),
      { markInbound: true },
    );
  });

  it('debe rechazar si la empresa no existe o está inactiva', async () => {
    const catalog = CatalogItemEntity.create({
      sku: 'MO-TEST',
      brand: 'Test',
      model: 'Test',
      categoryId: 'cat-1',
      isSerialized: false,
      minStockThreshold: 1,
      isSecondHand: false,
      active: true,
    });
    mockCatalogRepository.findById.mockResolvedValue(catalog);

    // Inactiva
    await expect(
      useCase.execute({
        items: [
          {
            catalogId: catalog.id,
            quantity: 5,
            hasSerialNumbers: false,
            companyId: 'comp-inactive',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    // No existe
    await expect(
      useCase.execute({
        items: [
          {
            catalogId: catalog.id,
            quantity: 5,
            hasSerialNumbers: false,
            companyId: 'comp-nonexistent',
          },
        ],
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('debe permitir ingresar inventario serializado y cuantitativo directamente a un puesto específico', async () => {
    const serializedCatalog = CatalogItemEntity.create({
      sku: 'LP-ASUS-TUF',
      brand: 'Asus',
      model: 'TUF F15',
      categoryId: 'cat-laptop',
      isSerialized: true,
      minStockThreshold: 2,
      isSecondHand: false,
      active: true,
    });
    const quantityCatalog = CatalogItemEntity.create({
      sku: 'MO-LOGI-M170',
      brand: 'Logitech',
      model: 'M170',
      categoryId: 'cat-mouse',
      isSerialized: false,
      minStockThreshold: 5,
      isSecondHand: false,
      active: true,
    });

    mockCatalogRepository.findById.mockResolvedValue(serializedCatalog);
    const serialResult = await useCase.execute({
      locationId: 'loc-puesto-1',
      items: [
        {
          catalogId: serializedCatalog.id,
          quantity: 1,
          hasSerialNumbers: true,
          purchasePrice: 2500,
          serialEntries: [{ serialNumber: 'SN-PUESTO-001', color: 'Negro', companyId: 'comp-a' }],
        },
      ],
    });

    expect(serialResult.locationId).toBe('loc-puesto-1');
    expect(serialResult.locationName).toBe('Puesto 102');
    expect(mockHardwareItemRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        serialNumber: 'SN-PUESTO-001',
        locationId: 'loc-puesto-1',
        companyId: 'comp-a',
      }),
      expect.anything(),
    );
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      serializedCatalog.id,
      'loc-puesto-1',
      'comp-a',
      1,
      2500,
      expect.anything(),
      { markInbound: true },
    );

    mockCatalogRepository.findById.mockResolvedValue(quantityCatalog);
    const qtyResult = await useCase.execute({
      locationId: 'loc-puesto-1',
      items: [
        {
          catalogId: quantityCatalog.id,
          quantity: 10,
          hasSerialNumbers: false,
          companyId: 'comp-b',
          purchasePrice: 35,
        },
      ],
    });

    expect(qtyResult.locationId).toBe('loc-puesto-1');
    expect(qtyResult.locationName).toBe('Puesto 102');
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      quantityCatalog.id,
      'loc-puesto-1',
      'comp-b',
      10,
      35,
      expect.anything(),
      { markInbound: true },
    );
    expect(mockAuditLogPort.record).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: 'UNIFIED_INVENTORY_INBOUND',
        payload: expect.objectContaining({
          locationId: 'loc-puesto-1',
          locationName: 'Puesto 102',
        }),
      }),
    );
  });

  it('debe rechazar el ingreso si la ubicación destino no existe, está inactiva o es vacía', async () => {
    const catalog = CatalogItemEntity.create({
      sku: 'MO-TEST-LOC',
      brand: 'Test',
      model: 'Loc',
      categoryId: 'cat-1',
      isSerialized: false,
      minStockThreshold: 1,
      isSecondHand: false,
      active: true,
    });
    mockCatalogRepository.findById.mockResolvedValue(catalog);

    await expect(
      useCase.execute({
        locationId: 'loc-inactive',
        items: [{ catalogId: catalog.id, quantity: 2, hasSerialNumbers: false, companyId: 'comp-a' }],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      useCase.execute({
        locationId: 'loc-nonexistent',
        items: [{ catalogId: catalog.id, quantity: 2, hasSerialNumbers: false, companyId: 'comp-a' }],
      }),
    ).rejects.toThrow(NotFoundException);

    await expect(
      useCase.execute({
        locationId: '   ',
        items: [{ catalogId: catalog.id, quantity: 2, hasSerialNumbers: false, companyId: 'comp-a' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('debe rechazar ingresos con cantidad menor a 1 (0 o negativa)', async () => {
    const catalog = CatalogItemEntity.create({
      sku: 'MO-MIN-1',
      brand: 'Logitech',
      model: 'M170',
      categoryId: 'cat-1',
      isSerialized: false,
      minStockThreshold: 1,
      isSecondHand: false,
      active: true,
    });
    mockCatalogRepository.findById.mockResolvedValue(catalog);

    await expect(
      useCase.execute({
        items: [{ catalogId: catalog.id, quantity: 0, hasSerialNumbers: false, companyId: 'comp-a' }],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      useCase.execute({
        items: [{ catalogId: catalog.id, quantity: -2, hasSerialNumbers: true }],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
