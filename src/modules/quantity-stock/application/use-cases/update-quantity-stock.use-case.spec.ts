import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UpdateQuantityStockUseCase } from './update-quantity-stock.use-case';
import { QuantityStockEntity } from '../../domain/entities/quantity-stock.entity';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';

describe('UpdateQuantityStockUseCase', () => {
  const olderInbound = new Date('2026-11-10T10:00:00.000Z');
  const newerInbound = new Date('2026-11-25T15:00:00.000Z');

  let useCase: UpdateQuantityStockUseCase;
  let mockQuantityStockRepo: any;
  let mockCatalogRepo: any;
  let mockCompanyRepo: any;
  let mockLocationRepo: any;
  let mockTransactionManager: any;
  let mockAuditLogPort: any;

  let sourceStock: QuantityStockEntity;
  let targetStock: QuantityStockEntity;

  beforeEach(() => {
    sourceStock = new QuantityStockEntity(
      'qs-source',
      'cat-qty',
      'loc-1',
      'comp-a',
      10,
      12,
      25,
      olderInbound,
      olderInbound,
      newerInbound,
    );
    targetStock = new QuantityStockEntity(
      'qs-target',
      'cat-qty',
      'loc-1',
      'comp-b',
      5,
      10,
      20,
      olderInbound,
      olderInbound,
      olderInbound,
    );

    mockQuantityStockRepo = {
      findById: jest.fn().mockImplementation(async (id: string) => (id === 'qs-source' ? sourceStock : null)),
      findByCatalogLocationAndCompany: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(async (e: QuantityStockEntity) => e),
      delete: jest.fn().mockImplementation(async () => {}),
    };

    mockCatalogRepo = {
      findById: jest.fn().mockResolvedValue(
        new CatalogItemEntity(
          'cat-qty',
          'LOG-M170',
          'Logitech',
          'M170',
          'cat-mouse',
          null,
          null,
          null,
          null,
          null,
          false,
          5,
          25,
          false,
          true,
          olderInbound,
        ),
      ),
    };

    mockCompanyRepo = {
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'comp-a') return new CompanyEntity('comp-a', 'Empresa A', '20601111111', 'Dir A', true, olderInbound, olderInbound);
        if (id === 'comp-b') return new CompanyEntity('comp-b', 'Empresa B', '20602222222', 'Dir B', true, olderInbound, olderInbound);
        if (id === 'comp-inactive') return new CompanyEntity('comp-inactive', 'Inactiva', '20603333333', 'Dir C', false, olderInbound, olderInbound);
        return null;
      }),
    };

    mockLocationRepo = {
      findById: jest.fn().mockResolvedValue(new LocationEntity('loc-1', 'Almacén Central', 'ALMACEN_CENTRAL', true, olderInbound)),
    };

    mockTransactionManager = {
      runInTransaction: jest.fn().mockImplementation(async (cb: any) => cb({ tx: true })),
    };

    mockAuditLogPort = {
      record: jest.fn().mockImplementation(async () => {}),
    };

    useCase = new UpdateQuantityStockUseCase(
      mockQuantityStockRepo,
      mockCatalogRepo,
      mockCompanyRepo,
      mockLocationRepo,
      mockTransactionManager,
      mockAuditLogPort,
    );
  });

  it('debe actualizar precios preservando quantity y lastInboundAt', async () => {
    const res = await useCase.execute('qs-source', { costPrice: 14, salePrice: 29 });

    expect(res.quantity).toBe(10);
    expect(res.costPrice).toBe(14);
    expect(res.salePrice).toBe(29);
    expect(res.lastInboundAt).toEqual(newerInbound);
    expect(mockQuantityStockRepo.delete).not.toHaveBeenCalled();
  });

  it('debe fusionar atómicamente si al cambiar companyId ya existe la tupla destino, conservando el lastInboundAt más reciente', async () => {
    mockQuantityStockRepo.findByCatalogLocationAndCompany.mockResolvedValue(targetStock);

    const res = await useCase.execute('qs-source', { companyId: 'comp-b', salePrice: 32 });

    expect(res.id).toBe('qs-target');
    expect(res.companyId).toBe('comp-b');
    expect(res.quantity).toBe(15);
    expect(res.salePrice).toBe(32);
    expect(res.lastInboundAt).toEqual(newerInbound);
    expect(mockQuantityStockRepo.delete).toHaveBeenCalledWith('qs-source', { tx: true });
    expect(mockAuditLogPort.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'UPDATE_QUANTITY_STOCK',
        payload: expect.objectContaining({ merged: true, sourceId: 'qs-source' }),
      }),
    );
  });

  it('debe rechazar con 400 Bad Request si el catálogo pertenece a un producto serializado', async () => {
    mockCatalogRepo.findById.mockResolvedValue(
      CatalogItemEntity.create({
        sku: 'LP-001',
        brand: 'Acer',
        model: 'Aspire',
        categoryId: 'cat-laptop',
        isSerialized: true,
        basePrice: 2000,
      }),
    );

    await expect(useCase.execute('qs-source', { salePrice: 30 })).rejects.toThrow(BadRequestException);
  });

  it('debe rechazar con 400 si el body está vacío o la empresa está inactiva, y 404 si no existe', async () => {
    await expect(useCase.execute('qs-source', {})).rejects.toThrow(BadRequestException);
    await expect(useCase.execute('qs-source', { companyId: 'comp-inactive' })).rejects.toThrow(BadRequestException);
    await expect(useCase.execute('qs-missing', { salePrice: 10 })).rejects.toThrow(NotFoundException);
  });
});
