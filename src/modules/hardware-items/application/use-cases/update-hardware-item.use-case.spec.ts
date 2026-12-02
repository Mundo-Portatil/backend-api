import { jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UpdateHardwareItemUseCase } from './update-hardware-item.use-case';
import { HardwareItemEntity } from '../../domain/entities/hardware-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { QuantityStockEntity } from '../../../quantity-stock/domain/entities/quantity-stock.entity';

describe('UpdateHardwareItemUseCase', () => {
  let useCase: UpdateHardwareItemUseCase;
  let mockHardwareItemRepository: any;
  let mockLocationRepository: any;
  let mockCompanyRepository: any;
  let mockQuantityStockRepository: any;
  let mockTransactionManager: any;
  let mockAuditLogPort: any;
  let existingItem: HardwareItemEntity;

  beforeEach(() => {
    existingItem = new HardwareItemEntity(
      'hw-1',
      'SN-ORIG-001',
      'cat-1',
      'loc-central',
      'comp-a',
      'EN_STOCK',
      'Negro',
      null,
      1500,
      2000,
      new Date('2026-11-10T10:00:00.000Z'),
      new Date('2026-11-10T10:00:00.000Z'),
      [],
      null,
      'Empresa A',
      '20601111111',
    );

    mockHardwareItemRepository = {
      findById: jest.fn().mockImplementation(async (id: string) => (id === 'hw-1' ? existingItem : null)),
      findBySerialNumber: jest.fn().mockResolvedValue(null),
      update: jest.fn().mockImplementation(async (entity: HardwareItemEntity) =>
        new HardwareItemEntity(
          entity.id,
          entity.serialNumber,
          entity.catalogId,
          entity.locationId,
          entity.companyId,
          entity.status,
          entity.color,
          entity.parentChassisId,
          entity.costPrice,
          entity.salePrice,
          entity.createdAt,
          entity.updatedAt,
          [],
          null,
          entity.companyId === 'comp-b' ? 'Empresa B' : 'Empresa A',
          entity.companyId === 'comp-b' ? '20602222222' : '20601111111',
        ),
      ),
    };

    mockLocationRepository = {
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'loc-puesto') return new LocationEntity('loc-puesto', 'Puesto 102', 'PUESTO', true, new Date());
        if (id === 'loc-inactive') return new LocationEntity('loc-inactive', 'Inactiva', 'PUESTO', false, new Date());
        return null;
      }),
    };

    mockCompanyRepository = {
      findById: jest.fn().mockImplementation(async (id: string) => {
        if (id === 'comp-b') return new CompanyEntity('comp-b', 'Empresa B', '20602222222', 'Dir B', true, new Date(), new Date());
        if (id === 'comp-inactive') return new CompanyEntity('comp-inactive', 'Inactiva', '20603333333', 'Dir C', false, new Date(), new Date());
        return null;
      }),
    };

    mockQuantityStockRepository = {
      findByCatalogLocationAndCompany: jest.fn().mockResolvedValue(
        new QuantityStockEntity('qs-1', 'cat-1', 'loc-central', 'comp-a', 3, 1500, 2000, new Date()),
      ),
      upsert: jest.fn().mockResolvedValue({}),
    };

    mockTransactionManager = {
      runInTransaction: jest.fn().mockImplementation(async (cb: any) => cb({ tx: true })),
    };

    mockAuditLogPort = {
      record: jest.fn().mockImplementation(async () => {}),
    };

    useCase = new UpdateHardwareItemUseCase(
      mockHardwareItemRepository,
      mockLocationRepository,
      mockCompanyRepository,
      mockQuantityStockRepository,
      mockTransactionManager,
      mockAuditLogPort,
    );
  });

  it('debe editar serialNumber, color y companyId sincronizando atómicamente QuantityStock (-1 / +1)', async () => {
    const result = await useCase.execute('hw-1', {
      serialNumber: ' sn-fix-001 ',
      color: 'Plata',
      companyId: 'comp-b',
    });

    expect(result.serialNumber).toBe('SN-FIX-001');
    expect(result.color).toBe('Plata');
    expect(result.companyId).toBe('comp-b');
    expect(result.companyName).toBe('Empresa B');
    expect(result.companyRuc).toBe('20602222222');

    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-central',
      'comp-a',
      -1,
      undefined,
      undefined,
      { tx: true },
    );
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-central',
      'comp-b',
      1,
      1500,
      2000,
      { tx: true },
    );
  });

  it('debe limpiar color cuando se envía null', async () => {
    const result = await useCase.execute('hw-1', { color: null });
    expect(result.color).toBeNull();
    expect(mockQuantityStockRepository.upsert).not.toHaveBeenCalled();
  });

  it('debe decrementar -1 en QuantityStock si pasa de EN_STOCK a EN_GARANTIA', async () => {
    const result = await useCase.execute('hw-1', { status: 'EN_GARANTIA' });
    expect(result.status).toBe('EN_GARANTIA');
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledTimes(1);
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-central',
      'comp-a',
      -1,
      undefined,
      undefined,
      { tx: true },
    );
  });

  it('debe incrementar +1 en QuantityStock si pasa de EN_GARANTIA a EN_STOCK', async () => {
    existingItem = existingItem.updateDetails({ status: 'EN_GARANTIA' });
    const result = await useCase.execute('hw-1', { status: 'EN_STOCK', locationId: 'loc-puesto' });
    expect(result.status).toBe('EN_STOCK');
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledTimes(1);
    expect(mockQuantityStockRepository.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-puesto',
      'comp-a',
      1,
      1500,
      2000,
      { tx: true },
    );
  });

  it('debe rechazar con 409 Conflict si serialNumber ya existe en otro ítem', async () => {
    mockHardwareItemRepository.findBySerialNumber.mockResolvedValue({ ...existingItem, id: 'hw-other' });

    await expect(useCase.execute('hw-1', { serialNumber: 'SN-TAKEN' })).rejects.toThrow(ConflictException);
  });

  it('debe rechazar con 404 si la empresa no existe y 400 si está inactiva', async () => {
    await expect(useCase.execute('hw-1', { companyId: 'comp-missing' })).rejects.toThrow(NotFoundException);
    await expect(useCase.execute('hw-1', { companyId: 'comp-inactive' })).rejects.toThrow(BadRequestException);
  });
});
