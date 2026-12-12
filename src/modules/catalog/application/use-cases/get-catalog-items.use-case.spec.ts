import { jest } from '@jest/globals';
import { GetCatalogItemsUseCase } from './get-catalog-items.use-case';
import { CatalogItemEntity } from '../../domain/entities/catalog-item.entity';

describe('GetCatalogItemsUseCase', () => {
  let useCase: GetCatalogItemsUseCase;
  let mockCatalogRepository: any;

  beforeEach(() => {
    mockCatalogRepository = {
      findAll: jest.fn(),
    };
    useCase = new GetCatalogItemsUseCase(mockCatalogRepository);
  });

  it('debe devolver items paginados con categoryName, totalStock, centralStock y puestosStock', async () => {
    const entity = new CatalogItemEntity(
      'cat-item-1',
      'NB-ACER-001',
      'Acer',
      'A515-56',
      'cat-1',
      'i5-1135G7',
      '16GB',
      '512GB',
      'Iris Xe',
      '15.6"',
      true,
      2,
      false,
      true,
      new Date('2026-11-14T21:10:00.000Z'),
    );

    mockCatalogRepository.findAll.mockResolvedValue({
      items: [
        {
          item: entity,
          categoryName: 'LAPTOP',
          totalStock: 7,
          centralStock: 5,
          puestosStock: 2,
        },
      ],
      total: 1,
    });

    const result = await useCase.execute({ locationId: 'loc-1', page: 1, limit: 20 });

    expect(mockCatalogRepository.findAll).toHaveBeenCalledWith({
      locationId: 'loc-1',
      page: 1,
      limit: 20,
    });
    expect(result.total).toBe(1);
    expect(result.items[0]).toEqual(
      expect.objectContaining({
        id: 'cat-item-1',
        categoryName: 'LAPTOP',
        totalStock: 7,
        centralStock: 5,
        puestosStock: 2,
      }),
    );
  });

  it('conserva el cálculo real de stock en productos inactivos y no fuerza filtro active cuando se omite', async () => {
    const activeEntity = new CatalogItemEntity(
      'cat-active',
      'NB-ACT-001',
      'Asus',
      'TUF F16',
      'cat-1',
      null,
      null,
      null,
      null,
      null,
      true,
      2,
      false,
      true,
      new Date('2026-11-14T21:10:00.000Z'),
    );
    const inactiveEntity = new CatalogItemEntity(
      'cat-inactive',
      'NB-OLD-001',
      'HP',
      'Pavilion',
      'cat-1',
      null,
      null,
      null,
      null,
      null,
      true,
      2,
      false,
      false,
      new Date('2026-11-15T21:10:00.000Z'),
    );

    mockCatalogRepository.findAll.mockResolvedValue({
      items: [
        {
          item: activeEntity,
          categoryName: 'LAPTOP',
          totalStock: 3,
          centralStock: 1,
          puestosStock: 2,
        },
        {
          item: inactiveEntity,
          categoryName: 'LAPTOP',
          totalStock: 2,
          centralStock: 2,
          puestosStock: 0,
        },
      ],
      total: 2,
    });

    const result = await useCase.execute({ page: 1, limit: 50 });

    expect(mockCatalogRepository.findAll).toHaveBeenCalledWith({
      page: 1,
      limit: 50,
    });
    expect(result.items[0].active).toBe(true);
    expect(result.items[1].active).toBe(false);
    expect(result.items[1].totalStock).toBe(2);
    expect(result.items[1].centralStock).toBe(2);
  });
});
