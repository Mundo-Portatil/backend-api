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
      2350,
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
});
