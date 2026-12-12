import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { GiftKitEntity } from '../../domain/entities/gift-kit.entity';
import { GiftKitItemEntity } from '../../domain/entities/gift-kit-item.entity';
import { UpdateGiftKitUseCase } from './update-gift-kit.use-case';

describe('UpdateGiftKitUseCase', () => {
  const existingKit = new GiftKitEntity(
    'kit-1',
    'Kit Básico',
    'Desc inicial',
    true,
    new Date('2026-12-01T00:00:00.000Z'),
    new Date('2026-12-01T00:00:00.000Z'),
    [
      new GiftKitItemEntity('item-1', 'kit-1', 'cat-1', 1, {
        sku: 'SKU-1',
        brand: 'Logitech',
        model: 'M170',
        categoryName: 'MOUSE',
        isSerialized: false,
        catalogActive: true,
      }),
    ],
  );

  const catalog2 = new CatalogItemEntity(
    'cat-2',
    'MOCH-01',
    'HP',
    'Mochila 15.6',
    'cat-acc',
    null,
    null,
    null,
    null,
    null,
    false,
    3,
    false,
    true,
    new Date(),
  );

  let useCase: UpdateGiftKitUseCase;
  let mockRepo: any;
  let mockCatalogRepo: any;
  let mockTxManager: any;
  let mockAuditLogPort: any;

  beforeEach(() => {
    mockRepo = {
      findById: jest.fn().mockResolvedValue(existingKit),
      findByNameCaseInsensitive: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(async (kit: GiftKitEntity) => kit),
    };
    mockCatalogRepo = {
      findById: jest.fn().mockImplementation(async (id: string) => (id === 'cat-2' ? catalog2 : null)),
    };
    mockTxManager = {
      runInTransaction: jest.fn().mockImplementation(async (op: any) => op('tx-mock')),
    };
    mockAuditLogPort = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    useCase = new UpdateGiftKitUseCase(mockRepo, mockCatalogRepo, mockTxManager, mockAuditLogPort);
  });

  it('debe reemplazar atómicamente los ítems dentro de TransactionManagerPort y auditar UPDATE_GIFT_KIT', async () => {
    const result = await useCase.execute(
      'kit-1',
      {
        name: 'Kit Actualizado',
        active: false,
        items: [{ catalogId: 'cat-2', quantity: 3 }],
      },
      'user-1',
      '127.0.0.1',
    );

    expect(mockTxManager.runInTransaction).toHaveBeenCalledTimes(1);
    expect(mockRepo.update).toHaveBeenCalledWith(expect.any(GiftKitEntity), true, 'tx-mock');
    expect(result.name).toBe('Kit Actualizado');
    expect(result.active).toBe(false);
    expect(mockAuditLogPort.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'UPDATE_GIFT_KIT',
        module: 'gift-kits',
      }),
    );
  });

  it('debe lanzar NotFoundException si el kit no existe', async () => {
    mockRepo.findById.mockResolvedValue(null);
    await expect(useCase.execute('missing', { active: false })).rejects.toThrow(NotFoundException);
  });

  it('debe lanzar ConflictException si el nuevo nombre colisiona con otro kit', async () => {
    mockRepo.findByNameCaseInsensitive.mockResolvedValue(
      new GiftKitEntity('kit-2', 'Otro Kit', null, true, new Date(), new Date(), []),
    );
    await expect(useCase.execute('kit-1', { name: 'Otro Kit' })).rejects.toThrow(ConflictException);
  });

  it('debe rechazar con 400 si se envía items vacío', async () => {
    await expect(useCase.execute('kit-1', { items: [] })).rejects.toThrow(BadRequestException);
  });
});
