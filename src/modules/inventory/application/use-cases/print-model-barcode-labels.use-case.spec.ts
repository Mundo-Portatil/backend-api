import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { PrintModelBarcodeLabelsUseCase } from './print-model-barcode-labels.use-case';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { QuantityStockEntity } from '../../../quantity-stock/domain/entities/quantity-stock.entity';

describe('PrintModelBarcodeLabelsUseCase', () => {
  const catalogCreatedAt = new Date('2026-11-01T10:00:00.000Z');
  const lastInboundAt = new Date('2026-11-25T18:30:00.000Z');
  const updatedAt = new Date('2026-11-29T12:00:00.000Z');

  const catalogItem = new CatalogItemEntity(
    'cat-1',
    'LOG-M170-GR',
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
    false,
    true,
    catalogCreatedAt,
  );
  const centralLoc = new LocationEntity('loc-central', 'Almacén Central', 'ALMACEN_CENTRAL', true, new Date());
  const companyA = new CompanyEntity('comp-a', 'Mundo Portátil S.A.C.', '20601234567', 'Dir', true, new Date(), new Date());

  let useCase: PrintModelBarcodeLabelsUseCase;
  let mockCatalogRepo: any;
  let mockLocationRepo: any;
  let mockQuantityStockRepo: any;
  let mockCompanyRepo: any;
  let mockAuditLogPort: any;

  beforeEach(() => {
    mockCatalogRepo = {
      findById: jest.fn().mockResolvedValue(catalogItem),
    };
    mockLocationRepo = {
      findById: jest.fn().mockResolvedValue(centralLoc),
      findAll: jest.fn().mockResolvedValue([centralLoc]),
    };
    mockQuantityStockRepo = {
      findByCatalogLocationAndCompany: jest.fn().mockResolvedValue(null),
      findLatestInboundByCatalogAndLocation: jest.fn().mockResolvedValue(null),
    };
    mockCompanyRepo = {
      findById: jest.fn().mockImplementation(async (id: string) => (id === 'comp-a' ? companyA : null)),
    };
    mockAuditLogPort = {
      record: jest.fn().mockImplementation(async () => {}),
    };

    useCase = new PrintModelBarcodeLabelsUseCase(
      mockCatalogRepo,
      mockLocationRepo,
      mockQuantityStockRepo,
      mockCompanyRepo,
      mockAuditLogPort,
    );
  });

  it('debe usar QuantityStock.lastInboundAt exacto cuando se envía companyId (sin usar updatedAt)', async () => {
    const stock = new QuantityStockEntity(
      'qs-1',
      'cat-1',
      'loc-central',
      'comp-a',
      20,
      35,
      updatedAt,
      catalogCreatedAt,
      lastInboundAt,
    );
    mockQuantityStockRepo.findByCatalogLocationAndCompany.mockResolvedValue(stock);

    const labels = await useCase.execute({
      catalogId: 'cat-1',
      copies: 2,
      companyId: 'comp-a',
    });

    expect(labels).toHaveLength(2);
    expect(labels[0]).toEqual(
      expect.objectContaining({
        entryDate: lastInboundAt,
        purchasePrice: 35,
        companyId: 'comp-a',
        companyName: 'Mundo Portátil S.A.C.',
        companyRuc: '20601234567',
      }),
    );
  });

  it('debe resolver el lastInboundAt más reciente en la ubicación cuando se omite companyId', async () => {
    const stock = new QuantityStockEntity(
      'qs-1',
      'cat-1',
      'loc-central',
      'comp-a',
      10,
      28,
      updatedAt,
      catalogCreatedAt,
      lastInboundAt,
    );
    mockQuantityStockRepo.findLatestInboundByCatalogAndLocation.mockResolvedValue({
      stock,
      companyId: 'comp-a',
      companyName: 'Mundo Portátil S.A.C.',
      companyRuc: '20601234567',
    });

    const labels = await useCase.execute({ catalogId: 'cat-1', copies: 1 });

    expect(labels[0].barcodeValue).toBe('LOG-M170-GR');
    expect(labels[0].companyName).toBe('Mundo Portátil S.A.C.');
    expect(labels[0].entryDate).toEqual(lastInboundAt);
    expect(labels[0].purchasePrice).toBe(28);
  });

  it('debe hacer fallback a ProductCatalog.createdAt si no hay registros en QuantityStock', async () => {
    const labels = await useCase.execute({ catalogId: 'cat-1', copies: 1 });

    expect(labels[0].entryDate).toEqual(catalogCreatedAt);
    expect(labels[0].purchasePrice).toBeNull();
  });

  it('debe incluir description recortada del catálogo o null cuando no tiene descripción', async () => {
    const labelsWithoutDesc = await useCase.execute({ catalogId: 'cat-1', copies: 1 });
    expect(labelsWithoutDesc[0].description).toBeNull();

    const catalogWithDesc = new CatalogItemEntity(
      'cat-1',
      'LOG-M170-GR',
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
      false,
      true,
      catalogCreatedAt,
      '  Receptor USB Nano 2.4GHz  ',
    );
    mockCatalogRepo.findById.mockResolvedValueOnce(catalogWithDesc);

    const labelsWithDesc = await useCase.execute({ catalogId: 'cat-1', copies: 1 });
    expect(labelsWithDesc[0].description).toBe('Receptor USB Nano 2.4GHz');
  });

  it('debe lanzar 404 si se pasa un companyId inexistente', async () => {
    await expect(
      useCase.execute({ catalogId: 'cat-1', copies: 1, companyId: 'comp-missing' }),
    ).rejects.toThrow(NotFoundException);
  });
});
