import { jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { ScanHardwareItemUseCase } from './scan-hardware-item.use-case';
import { HardwareItemEntity } from '../../domain/entities/hardware-item.entity';

describe('ScanHardwareItemUseCase', () => {
  it('encuentra por serie exacta y también por equivalente ASCII cuando el código impreso transliteró Ñ a N', async () => {
    const itemWithEnye = new HardwareItemEntity(
      'hw-1',
      'S-NÑ24789800032834',
      'cat-1',
      'loc-1',
      'comp-1',
      'EN_STOCK',
      null,
      null,
      200,
      new Date('2026-12-13T18:00:00.000Z'),
      new Date('2026-12-13T18:00:00.000Z'),
      [],
      null,
      'Dante Huaman',
      '10400000001',
    );

    const mockRepo: any = {
      findBySerialNumber: jest.fn(async (serial: string) =>
        serial === 'S-NÑ24789800032834' ? itemWithEnye : null,
      ),
      findByNormalizedSerial: jest.fn(async (normalized: string) =>
        normalized === 'S-NN24789800032834' ? itemWithEnye : null,
      ),
    };

    const useCase = new ScanHardwareItemUseCase(mockRepo);

    const exact = await useCase.execute('S-NÑ24789800032834');
    expect(exact.serialNumber).toBe('S-NÑ24789800032834');

    const scannedFromLabel = await useCase.execute('S-NN24789800032834');
    expect(scannedFromLabel.id).toBe('hw-1');
    expect(scannedFromLabel.serialNumber).toBe('S-NÑ24789800032834');
    expect(mockRepo.findByNormalizedSerial).toHaveBeenCalledWith('S-NN24789800032834', {
      parent: true,
      components: true,
    });

    await expect(useCase.execute('NO-EXISTE')).rejects.toThrow(NotFoundException);
  });
});
