import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { ResolveWarrantyItemUseCase } from './resolve-warranty-item.use-case';
import { HardwareItemEntity } from '../../../hardware-items/domain/entities/hardware-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';

describe('ResolveWarrantyItemUseCase', () => {
  let useCase: ResolveWarrantyItemUseCase;
  let mockHwRepo: any;
  let mockQsRepo: any;
  let mockLocationRepo: any;
  let mockTxManager: any;
  let mockAuditLog: any;

  beforeEach(() => {
    mockHwRepo = {
      findById: jest.fn<any>(),
      update: jest.fn<any>().mockImplementation(async (hw: any) => hw),
    };
    mockQsRepo = {
      upsert: jest.fn<any>().mockResolvedValue({}),
    };
    mockLocationRepo = {
      findById: jest.fn<any>().mockResolvedValue(
        new LocationEntity('loc-central', 'Almacén Central', 'ALMACEN_CENTRAL', true, new Date()),
      ),
    };
    mockTxManager = {
      runInTransaction: jest.fn<any>().mockImplementation(async (cb: any) => cb({})),
    };
    mockAuditLog = {
      record: jest.fn<any>().mockResolvedValue(undefined),
    };

    useCase = new ResolveWarrantyItemUseCase(
      mockHwRepo,
      mockQsRepo,
      mockLocationRepo,
      mockTxManager,
      mockAuditLog,
    );
  });

  it('reingresa equipo EN_GARANTIA a EN_STOCK sumando +1 en QuantityStock sin tocar lastInboundAt', async () => {
    const hw = new HardwareItemEntity(
      'hw-1',
      'SN-GAR-01',
      'cat-1',
      'loc-central',
      'comp-a',
      'EN_GARANTIA',
      null,
      null,
      1800,
    );
    mockHwRepo.findById.mockResolvedValue(hw);

    const res = await useCase.execute(
      'hw-1',
      {
        resolution: 'REINGRESO_STOCK',
        locationId: 'loc-central',
        notes: 'Reparado por marca',
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.status).toBe('EN_STOCK');
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-central',
      'comp-a',
      1,
      1800,
      expect.anything(),
    );
  });

  it('pasa equipo EN_GARANTIA a DE_BAJA sin incrementar QuantityStock', async () => {
    const hw = new HardwareItemEntity(
      'hw-1',
      'SN-GAR-01',
      'cat-1',
      'loc-central',
      'comp-a',
      'EN_GARANTIA',
    );
    mockHwRepo.findById.mockResolvedValue(hw);

    const res = await useCase.execute(
      'hw-1',
      { resolution: 'DE_BAJA', notes: 'Daño irreparable en placa' },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.status).toBe('DE_BAJA');
    expect(mockQsRepo.upsert).not.toHaveBeenCalled();
  });

  it('rechaza si el equipo no está en estado EN_GARANTIA', async () => {
    const hw = new HardwareItemEntity('hw-1', 'SN-1', 'cat-1', 'loc-central', 'comp-a', 'EN_STOCK');
    mockHwRepo.findById.mockResolvedValue(hw);

    await expect(
      useCase.execute(
        'hw-1',
        { resolution: 'DE_BAJA', notes: 'Test' },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
