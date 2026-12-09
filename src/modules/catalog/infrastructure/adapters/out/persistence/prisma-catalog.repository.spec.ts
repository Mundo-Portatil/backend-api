import { jest } from '@jest/globals';
import { PrismaCatalogRepository } from './prisma-catalog.repository';

describe('PrismaCatalogRepository.findAll', () => {
  let repo: PrismaCatalogRepository;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      productCatalog: {
        findMany: jest.fn(),
        count: jest.fn(),
      },
      quantityStock: {
        groupBy: jest.fn(),
      },
      location: {
        findMany: jest.fn(),
      },
    };
    repo = new PrismaCatalogRepository(mockPrisma);
  });

  it('debe agregar stock con una sola consulta groupBy y calcular centralStock, puestosStock y totalStock', async () => {
    const now = new Date('2026-11-20T10:00:00.000Z');
    mockPrisma.productCatalog.findMany.mockResolvedValue([
      {
        id: 'prod-1',
        sku: 'SKU-1',
        brand: 'Acer',
        model: 'A515',
        categoryId: 'cat-1',
        processor: null,
        ramCapacity: null,
        storageCapacity: null,
        gpu: null,
        screenSize: null,
        isSerialized: true,
        minStockThreshold: 2,
        isSecondHand: false,
        active: true,
        createdAt: now,
        category: { name: 'LAPTOP' },
      },
      {
        id: 'prod-2',
        sku: 'SKU-2',
        brand: 'Logitech',
        model: 'M170',
        categoryId: 'cat-2',
        processor: null,
        ramCapacity: null,
        storageCapacity: null,
        gpu: null,
        screenSize: null,
        isSerialized: false,
        minStockThreshold: 5,
        isSecondHand: false,
        active: true,
        createdAt: now,
        category: { name: 'MOUSE' },
      },
    ]);
    mockPrisma.productCatalog.count.mockResolvedValue(2);
    mockPrisma.quantityStock.groupBy.mockResolvedValue([
      { catalogId: 'prod-1', locationId: 'loc-central', _sum: { quantity: 5 } },
      { catalogId: 'prod-1', locationId: 'loc-puesto-1', _sum: { quantity: 2 } },
      { catalogId: 'prod-1', locationId: 'loc-puesto-2', _sum: { quantity: 1 } },
    ]);
    mockPrisma.location.findMany.mockResolvedValue([
      { id: 'loc-central', type: 'ALMACEN_CENTRAL' },
      { id: 'loc-puesto-1', type: 'PUESTO' },
      { id: 'loc-puesto-2', type: 'PUESTO' },
    ]);

    const resGlobal = await repo.findAll({ page: 1, limit: 50 });

    expect(mockPrisma.productCatalog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ active: 'desc' }, { createdAt: 'desc' }],
      }),
    );
    expect(mockPrisma.quantityStock.groupBy).toHaveBeenCalledTimes(1);
    expect(resGlobal.items[0]).toEqual(
      expect.objectContaining({
        categoryName: 'LAPTOP',
        centralStock: 5,
        puestosStock: 3,
        totalStock: 8,
      }),
    );
    expect(resGlobal.items[1]).toEqual(
      expect.objectContaining({
        categoryName: 'MOUSE',
        centralStock: 0,
        puestosStock: 0,
        totalStock: 0,
      }),
    );

    const resFiltered = await repo.findAll({ locationId: 'loc-puesto-1', page: 1, limit: 50 });
    expect(resFiltered.items[0].totalStock).toBe(2);
    expect(resFiltered.items[0].centralStock).toBe(5);
    expect(resFiltered.items[0].puestosStock).toBe(3);
  });
});
