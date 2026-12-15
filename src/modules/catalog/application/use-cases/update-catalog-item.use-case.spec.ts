import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UpdateCatalogItemUseCase } from './update-catalog-item.use-case';
import { CatalogItemEntity } from '../../domain/entities/catalog-item.entity';
import { CategoryEntity } from '../../../categories/domain/entities/category.entity';

describe('UpdateCatalogItemUseCase', () => {
  let useCase: UpdateCatalogItemUseCase;
  let mockCatalogRepository: any;
  let mockCategoryRepository: any;
  let mockAuditLogPort: any;
  let existing: CatalogItemEntity;

  beforeEach(() => {
    existing = new CatalogItemEntity(
      'cat-item-1',
      'NB-ACER-001',
      'Acer',
      'A515-56',
      'cat-1',
      'i5',
      '16GB',
      '512GB',
      null,
      null,
      true,
      2,
      false,
      true,
      new Date(),
    );

    mockCatalogRepository = {
      findById: jest.fn().mockImplementation(async (id: string) => (id === 'cat-item-1' ? existing : null)),
      findBySku: jest.fn().mockResolvedValue(null),
      hasPhysicalStock: jest.fn().mockResolvedValue(false),
      update: jest.fn().mockImplementation(async (e: any) => e),
    };

    mockCategoryRepository = {
      findById: jest.fn().mockResolvedValue(new CategoryEntity('cat-2', 'ULTRABOOK', null, true, new Date())),
    };

    mockAuditLogPort = {
      record: jest.fn().mockImplementation(async () => {}),
    };

    useCase = new UpdateCatalogItemUseCase(
      mockCatalogRepository,
      mockCategoryRepository,
      mockAuditLogPort,
    );
  });

  it('debe actualizar el SKU normalizado a mayúsculas si no colisiona', async () => {
    const result = await useCase.execute('cat-item-1', { sku: '  nb-acer-v2 ', minStockThreshold: 4 });

    expect(result.sku).toBe('NB-ACER-V2');
    expect(result.minStockThreshold).toBe(4);
    expect(mockCatalogRepository.update).toHaveBeenCalled();
  });

  it('debe rechazar con 409 Conflict si el nuevo SKU pertenece a otro producto', async () => {
    mockCatalogRepository.findBySku.mockResolvedValue({ ...existing, id: 'other-id', sku: 'SKU-DUP' });

    await expect(
      useCase.execute('cat-item-1', { sku: 'sku-dup' }),
    ).rejects.toThrow(ConflictException);
  });

  it('debe rechazar con 400 Bad Request al cambiar isSerialized cuando existen existencias físicas', async () => {
    mockCatalogRepository.hasPhysicalStock.mockResolvedValue(true);

    await expect(
      useCase.execute('cat-item-1', { isSerialized: false }),
    ).rejects.toThrow(BadRequestException);
  });

  it('debe permitir cambiar isSerialized cuando no existen existencias físicas', async () => {
    mockCatalogRepository.hasPhysicalStock.mockResolvedValue(false);

    const result = await useCase.execute('cat-item-1', { isSerialized: false });
    expect(result.isSerialized).toBe(false);
  });

  it('debe lanzar 404 si el producto no existe', async () => {
    await expect(useCase.execute('missing-id', { minStockThreshold: 3 })).rejects.toThrow(NotFoundException);
  });

  it('debe permitir actualizar y limpiar el campo opcional description', async () => {
    const withDescription = await useCase.execute('cat-item-1', {
      description: '  Incluye mochila y mouse inalámbrico  ',
    });
    expect(withDescription.description).toBe('Incluye mochila y mouse inalámbrico');

    existing = new CatalogItemEntity(
      existing.id,
      existing.sku,
      existing.brand,
      existing.model,
      existing.categoryId,
      existing.processor,
      existing.ramCapacity,
      existing.storageCapacity,
      existing.gpu,
      existing.screenSize,
      existing.isSerialized,
      existing.minStockThreshold,
      existing.isSecondHand,
      existing.active,
      existing.createdAt,
      withDescription.description,
    );

    const cleared = await useCase.execute('cat-item-1', { description: '   ' });
    expect(cleared.description).toBeNull();
  });
});
