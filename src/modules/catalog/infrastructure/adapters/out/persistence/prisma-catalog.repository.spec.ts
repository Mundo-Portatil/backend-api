import { jest } from '@jest/globals';
import { PrismaCatalogRepository } from './prisma-catalog.repository';

describe('PrismaCatalogRepository.findAll', () => {
  let repo: PrismaCatalogRepository;
  let mockPrisma: any;

  beforeEach(() => {
    mockPrisma = {
      productCatalog: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        count: jest.fn(),
      },
      quantityStock: {
        groupBy: jest.fn(),
      },
      hardwareItem: {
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

  it('findDetailWithStockSummary ejecuta todas las consultas en paralelo, incluye quantityStocks e ignora groupBy de hardware cuando no es serializado', async () => {
    const now = new Date('2026-11-20T10:00:00.000Z');
    mockPrisma.productCatalog.findUnique.mockResolvedValue({
      id: 'prod-qty',
      sku: 'SKU-QTY',
      brand: 'Logitech',
      model: 'M170',
      categoryId: 'cat-2',
      processor: null,
      ramCapacity: null,
      storageCapacity: null,
      gpu: null,
      screenSize: null,
      description: null,
      isSerialized: false,
      minStockThreshold: 2,
      isSecondHand: false,
      active: true,
      createdAt: now,
      category: { name: 'MOUSE' },
      quantityStocks: [
        {
          id: 'qs-1',
          catalogId: 'prod-qty',
          locationId: 'loc-central',
          companyId: 'comp-1',
          quantity: 7,
          company: { name: 'Mundo Portátil S.A.C.', ruc: '20601234567' },
        },
      ],
    });
    mockPrisma.location.findMany.mockResolvedValue([
      { id: 'loc-central', name: 'Almacén Central', type: 'ALMACEN_CENTRAL' },
      { id: 'loc-puesto', name: 'Puesto 102', type: 'PUESTO' },
    ]);
    // Aunque hardwareItem.groupBy devuelva conteo residual, debe ignorarse al no ser serializado
    mockPrisma.hardwareItem.groupBy.mockResolvedValue([
      { locationId: 'loc-central', _count: { id: 99 } },
    ]);

    const detail = await repo.findDetailWithStockSummary('prod-qty');

    expect(mockPrisma.productCatalog.findUnique).toHaveBeenCalledWith({
      where: { id: 'prod-qty' },
      include: {
        category: true,
        quantityStocks: { include: { company: true } },
      },
    });
    expect(mockPrisma.location.findMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.hardwareItem.groupBy).toHaveBeenCalledTimes(1);
    expect(detail?.totalStockOverall).toBe(7);
    expect(detail?.stockSummary).toEqual([
      {
        locationId: 'loc-central',
        locationName: 'Almacén Central',
        locationType: 'ALMACEN_CENTRAL',
        serializedCount: 0,
        quantityCount: 7,
        totalAvailable: 7,
        companyBreakdown: [
          {
            companyId: 'comp-1',
            companyName: 'Mundo Portátil S.A.C.',
            companyRuc: '20601234567',
            quantity: 7,
          },
        ],
      },
      {
        locationId: 'loc-puesto',
        locationName: 'Puesto 102',
        locationType: 'PUESTO',
        serializedCount: 0,
        quantityCount: 0,
        totalAvailable: 0,
        companyBreakdown: [],
      },
    ]);
  });
});
