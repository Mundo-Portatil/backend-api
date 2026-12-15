import { jest } from '@jest/globals';
import { GiftKitEntity } from '../../domain/entities/gift-kit.entity';
import { GiftKitItemEntity } from '../../domain/entities/gift-kit-item.entity';
import { GetGiftKitsUseCase } from './get-gift-kits.use-case';

describe('GetGiftKitsUseCase', () => {
  it('debe listar kits con sus ítems expandidos incluyendo catalogActive', async () => {
    const kit = new GiftKitEntity('kit-1', 'Kit Gamer', 'Incluye mouse', true, new Date(), new Date(), [
      new GiftKitItemEntity('item-1', 'kit-1', 'cat-1', 1, {
        sku: 'SKU-1',
        brand: 'Razer',
        model: 'DeathAdder',
        categoryName: 'MOUSE',
        processor: null,
        ramCapacity: null,
        storageCapacity: null,
        gpu: null,
        screenSize: 'Estándar',
        isSerialized: false,
        catalogActive: false,
      }),
    ]);

    const mockRepo: any = {
      findAll: jest.fn().mockResolvedValue([kit]),
    };

    const useCase = new GetGiftKitsUseCase(mockRepo);
    const result = await useCase.execute({ active: true, search: '  gamer ' });

    expect(mockRepo.findAll).toHaveBeenCalledWith({ active: true, search: 'gamer' });
    expect(result).toHaveLength(1);
    expect(result[0].items[0].catalogActive).toBe(false);
    expect(result[0].items[0].screenSize).toBe('Estándar');
  });
});
