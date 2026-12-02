import { jest } from '@jest/globals';
import { InboundQuantityStockUseCase } from './inbound-quantity-stock.use-case';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { QuantityStockEntity } from '../../domain/entities/quantity-stock.entity';

describe('InboundQuantityStockUseCase', () => {
  it('debe invocar upsert con markInbound: true y devolver createdAt y lastInboundAt', async () => {
    const createdAt = new Date('2026-11-01T10:00:00.000Z');
    const lastInboundAt = new Date('2026-12-01T19:00:00.000Z');

    const mockQuantityStockRepo: any = {
      upsert: jest.fn().mockResolvedValue(
        new QuantityStockEntity(
          'qs-1',
          'cat-1',
          'loc-1',
          'comp-1',
          25,
          12.5,
          25,
          lastInboundAt,
          createdAt,
          lastInboundAt,
        ),
      ),
    };
    const mockCatalogRepo: any = {
      findById: jest.fn().mockResolvedValue(
        new CatalogItemEntity('cat-1', 'LOG-M170', 'Logitech', 'M170', 'c1', null, null, null, null, null, false, 5, 25, false, true, createdAt),
      ),
    };
    const mockLocationRepo: any = {
      findById: jest.fn().mockResolvedValue(new LocationEntity('loc-1', 'Almacén Central', 'ALMACEN_CENTRAL', true, createdAt)),
    };
    const mockCompanyRepo: any = {
      findById: jest.fn().mockResolvedValue(new CompanyEntity('comp-1', 'Mundo Portátil S.A.C.', '20601234567', 'Dir', true, createdAt, createdAt)),
    };
    const mockAuditLogPort: any = {
      record: jest.fn().mockImplementation(async () => {}),
    };

    const useCase = new InboundQuantityStockUseCase(
      mockQuantityStockRepo,
      mockCatalogRepo,
      mockLocationRepo,
      mockCompanyRepo,
      mockAuditLogPort,
    );

    const res = await useCase.execute({
      catalogId: 'cat-1',
      locationId: 'loc-1',
      companyId: 'comp-1',
      quantity: 10,
      costPrice: 12.5,
      salePrice: 25,
    });

    expect(mockQuantityStockRepo.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-1',
      'comp-1',
      10,
      12.5,
      25,
      undefined,
      { markInbound: true },
    );
    expect(res.createdAt).toEqual(createdAt);
    expect(res.lastInboundAt).toEqual(lastInboundAt);
    expect(res.isSerialized).toBe(false);
  });
});
