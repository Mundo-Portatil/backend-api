import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { GiftKitEntity } from '../../domain/entities/gift-kit.entity';
import { GiftKitItemEntity } from '../../domain/entities/gift-kit-item.entity';
import { CreateGiftKitUseCase } from './create-gift-kit.use-case';

describe('CreateGiftKitUseCase', () => {
  const activeMouse = new CatalogItemEntity(
    'cat-mouse',
    'LOG-M170',
    'Logitech',
    'M170',
    'cat-acc',
    null,
    null,
    null,
    null,
    null,
    false,
    5,
    false,
    true,
    new Date(),
  );
  const inactiveBag = new CatalogItemEntity(
    'cat-bag',
    'FUN-156',
    'Targus',
    'Funda 15.6',
    'cat-acc',
    null,
    null,
    null,
    null,
    null,
    false,
    2,
    false,
    false,
    new Date(),
  );

  let useCase: CreateGiftKitUseCase;
  let mockGiftKitRepo: any;
  let mockCatalogRepo: any;
  let mockAuditLogPort: any;

  beforeEach(() => {
    mockGiftKitRepo = {
      findByNameCaseInsensitive: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (kit: GiftKitEntity) =>
        new GiftKitEntity(
          'kit-1',
          kit.name,
          kit.description,
          kit.active,
          kit.createdAt,
          kit.updatedAt,
          kit.items.map(
            (i, idx) =>
              new GiftKitItemEntity(`item-${idx}`, 'kit-1', i.catalogId, i.quantity, {
                sku: activeMouse.sku,
                brand: activeMouse.brand,
                model: activeMouse.model,
                categoryName: 'ACCESORIOS',
                isSerialized: activeMouse.isSerialized,
                catalogActive: activeMouse.active,
              }),
          ),
        ),
      ),
    };
    mockCatalogRepo = {
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'cat-mouse') return activeMouse;
        if (id === 'cat-bag') return inactiveBag;
        return null;
      }),
    };
    mockAuditLogPort = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    useCase = new CreateGiftKitUseCase(mockGiftKitRepo, mockCatalogRepo, mockAuditLogPort);
  });

  it('debe crear un kit válido, devolver catalogActive y registrar CREATE_GIFT_KIT', async () => {
    const result = await useCase.execute(
      {
        name: '  Kit Laptop Básico  ',
        description: 'Mouse de regalo',
        items: [{ catalogId: 'cat-mouse', quantity: 2 }],
      },
      'user-1',
      '127.0.0.1',
    );

    expect(result.id).toBe('kit-1');
    expect(result.name).toBe('Kit Laptop Básico');
    expect(result.active).toBe(true);
    expect(result.items).toEqual([
      expect.objectContaining({
        catalogId: 'cat-mouse',
        sku: 'LOG-M170',
        brand: 'Logitech',
        model: 'M170',
        categoryName: 'ACCESORIOS',
        isSerialized: false,
        catalogActive: true,
        quantity: 2,
      }),
    ]);
    expect(mockAuditLogPort.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        action: 'CREATE_GIFT_KIT',
        module: 'gift-kits',
      }),
    );
  });

  it('debe rechazar con 409 si ya existe un kit con el mismo nombre (case-insensitive)', async () => {
    mockGiftKitRepo.findByNameCaseInsensitive.mockResolvedValue(
      new GiftKitEntity('existing', 'Kit Laptop Básico', null, true, new Date(), new Date(), []),
    );

    await expect(
      useCase.execute({
        name: 'kit laptop básico',
        items: [{ catalogId: 'cat-mouse', quantity: 1 }],
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('debe rechazar con 400 si hay catalogId duplicados en items', async () => {
    await expect(
      useCase.execute({
        name: 'Kit Duplicado',
        items: [
          { catalogId: 'cat-mouse', quantity: 1 },
          { catalogId: 'cat-mouse', quantity: 2 },
        ],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('debe rechazar con 404 si el catalogId no existe', async () => {
    await expect(
      useCase.execute({
        name: 'Kit Inexistente',
        items: [{ catalogId: 'missing-id', quantity: 1 }],
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('debe rechazar con 400 si un producto del catálogo está inactivo', async () => {
    await expect(
      useCase.execute({
        name: 'Kit Producto Inactivo',
        items: [{ catalogId: 'cat-bag', quantity: 1 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
