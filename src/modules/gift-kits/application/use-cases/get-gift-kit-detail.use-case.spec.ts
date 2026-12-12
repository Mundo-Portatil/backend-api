import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { GiftKitEntity } from '../../domain/entities/gift-kit.entity';
import { GiftKitItemEntity } from '../../domain/entities/gift-kit-item.entity';
import { GetGiftKitDetailUseCase } from './get-gift-kit-detail.use-case';

describe('GetGiftKitDetailUseCase', () => {
  it('debe retornar el detalle del kit cuando existe', async () => {
    const kit = new GiftKitEntity('kit-1', 'Kit Oficina', null, true, new Date(), new Date(), [
      new GiftKitItemEntity('item-1', 'kit-1', 'cat-1', 2, {
        sku: 'SKU-1',
        brand: 'Logitech',
        model: 'M170',
        categoryName: 'MOUSE',
        isSerialized: false,
        catalogActive: true,
      }),
    ]);

    const mockRepo: any = {
      findById: jest.fn().mockResolvedValue(kit),
    };

    const useCase = new GetGiftKitDetailUseCase(mockRepo);
    const result = await useCase.execute('kit-1');

    expect(result.id).toBe('kit-1');
    expect(result.items).toHaveLength(1);
  });

  it('debe lanzar NotFoundException si el kit no existe', async () => {
    const mockRepo: any = {
      findById: jest.fn().mockResolvedValue(null),
    };

    const useCase = new GetGiftKitDetailUseCase(mockRepo);
    await expect(useCase.execute('missing')).rejects.toThrow(NotFoundException);
  });
});
