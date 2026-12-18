import { jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { ResolveWarrantyItemUseCase } from './resolve-warranty-item.use-case';
import { ResolveDirectWarrantyItemUseCase } from './resolve-direct-warranty-item.use-case';
import { WarrantyReturnEntity } from '../../domain/entities/warranty-return.entity';
import { WarrantyReturnItemEntity } from '../../domain/entities/warranty-return-item.entity';
import { HardwareItemEntity } from '../../../hardware-items/domain/entities/hardware-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { QuantityStockEntity } from '../../../quantity-stock/domain/entities/quantity-stock.entity';

describe('ResolveWarrantyItemUseCase & ResolveDirectWarrantyItemUseCase', () => {
  let resolveWarrantyItemUseCase: ResolveWarrantyItemUseCase;
  let resolveDirectUseCase: ResolveDirectWarrantyItemUseCase;
  let mockWarrantyRepo: any;
  let mockHwRepo: any;
  let mockQsRepo: any;
  let mockLocationRepo: any;
  let mockTxManager: any;
  let mockAuditLog: any;

  const baseWarranty = new WarrantyReturnEntity(
    'war-1',
    'GAR-100200',
    'DEVOLUCION_DINERO',
    'sale-1',
    null,
    null,
    null,
    null,
    'Falla fábrica',
    2500,
    0,
    'admin-1',
    'loc-central',
    new Date(),
  );

  beforeEach(() => {
    mockWarrantyRepo = {
      findWarrantyItemById: jest.fn<any>(),
      resolveWarrantyItem: jest.fn<any>().mockImplementation(async (it: any) => it),
      hasPendingWarrantyItemForHardware: jest.fn<any>().mockResolvedValue(false),
    };
    mockHwRepo = {
      findById: jest.fn<any>(),
      update: jest.fn<any>().mockImplementation(async (hw: any) => hw),
    };
    mockQsRepo = {
      findByCatalogLocationAndCompany: jest.fn<any>().mockResolvedValue(null),
      upsert: jest.fn<any>().mockResolvedValue({}),
    };
    mockLocationRepo = {
      findById: jest.fn<any>().mockResolvedValue(
        new LocationEntity(
          'loc-central',
          'Almacén Central',
          'ALMACEN_CENTRAL',
          true,
          new Date(),
        ),
      ),
    };
    mockTxManager = {
      runInTransaction: jest.fn<any>().mockImplementation(async (cb: any) => cb({})),
    };
    mockAuditLog = {
      record: jest.fn<any>().mockResolvedValue(undefined),
    };

    resolveWarrantyItemUseCase = new ResolveWarrantyItemUseCase(
      mockWarrantyRepo,
      mockHwRepo,
      mockQsRepo,
      mockLocationRepo,
      mockTxManager,
      mockAuditLog,
    );

    resolveDirectUseCase = new ResolveDirectWarrantyItemUseCase(
      mockWarrantyRepo,
      mockHwRepo,
      mockQsRepo,
      mockLocationRepo,
      mockTxManager,
      mockAuditLog,
    );
  });

  it('reingresa WarrantyReturnItem serializado a EN_STOCK preservando purchasePrice existente en QuantityStock', async () => {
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
    const wri = new WarrantyReturnItemEntity(
      'wri-1',
      'war-1',
      'si-1',
      'hw-1',
      'cat-1',
      'comp-a',
      'Laptop Lenovo',
      'SN-GAR-01',
      1,
      2500,
      false,
      false,
      'EN_GARANTIA',
      'PENDIENTE',
    );
    mockWarrantyRepo.findWarrantyItemById.mockResolvedValue({
      item: wri,
      warranty: baseWarranty,
      originalCompanyId: 'comp-a',
    });
    mockHwRepo.findById.mockResolvedValue(hw);
    mockQsRepo.findByCatalogLocationAndCompany.mockResolvedValue(
      new QuantityStockEntity('qs-1', 'cat-1', 'loc-central', 'comp-a', 3, 1950, new Date()),
    );

    const res = await resolveWarrantyItemUseCase.execute(
      'wri-1',
      {
        resolution: 'REINGRESO_STOCK',
        locationId: 'loc-central',
        notes: 'Reparado por proveedor',
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.source).toBe('WARRANTY_RETURN');
    expect(res.hardwareStatus).toBe('EN_STOCK');
    expect(res.resolutionStatus).toBe('REINGRESO_STOCK');
    // Pasa undefined para NO sobrescribir el purchasePrice existente (1950) en QuantityStock
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-central',
      'comp-a',
      1,
      undefined,
      expect.anything(),
    );
  });

  it('reingresa WarrantyReturnItem cuantitativo sumando su cantidad sin tocar purchasePrice ni lastInboundAt', async () => {
    const wriQty = new WarrantyReturnItemEntity(
      'wri-qty',
      'war-1',
      'si-2',
      null,
      'cat-mouse',
      'comp-a',
      'Mouse Logitech M170',
      null,
      2,
      45,
      false,
      false,
      'EN_GARANTIA',
      'PENDIENTE',
    );
    mockWarrantyRepo.findWarrantyItemById.mockResolvedValue({
      item: wriQty,
      warranty: baseWarranty,
      originalCompanyId: 'comp-a',
    });

    const res = await resolveWarrantyItemUseCase.execute(
      'wri-qty',
      {
        resolution: 'REINGRESO_STOCK',
        locationId: 'loc-central',
        notes: 'Cambiados sellados por distribuidor',
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.hardwareStatus).toBeNull();
    expect(res.quantity).toBe(2);
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-central',
      'comp-a',
      2,
      undefined,
      expect.anything(),
    );
  });

  it('Ajuste #1: resuelve HardwareItem directo en EN_GARANTIA (sin venta) y bloquea si tiene WarrantyReturnItem pendiente', async () => {
    const hwDirect = new HardwareItemEntity(
      'hw-direct',
      'SN-DIRECT-01',
      'cat-1',
      'loc-central',
      'comp-a',
      'EN_GARANTIA',
      null,
      null,
      2000,
    );
    mockHwRepo.findById.mockResolvedValue(hwDirect);

    // Si tiene un WarrantyReturnItem pendiente, rechaza con 409
    mockWarrantyRepo.hasPendingWarrantyItemForHardware.mockResolvedValueOnce(true);
    await expect(
      resolveDirectUseCase.execute(
        'hw-direct',
        {
          resolution: 'REINGRESO_STOCK',
          locationId: 'loc-central',
          notes: 'Intento por ruta directa',
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(ConflictException);

    // Sin WarrantyReturnItem pendiente, resuelve correctamente y registra bitácora
    mockWarrantyRepo.hasPendingWarrantyItemForHardware.mockResolvedValueOnce(false);
    const res = await resolveDirectUseCase.execute(
      'hw-direct',
      {
        resolution: 'REINGRESO_STOCK',
        locationId: 'loc-central',
        notes: 'Equipo directo revisado y operativo',
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.source).toBe('DIRECT_INVENTORY');
    expect(res.warrantyReturnItemId).toBeNull();
    expect(res.hardwareStatus).toBe('EN_STOCK');
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-1',
      'loc-central',
      'comp-a',
      1,
      2000,
      expect.anything(),
    );
    expect(mockAuditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'WARRANTY_ITEM_RESOLVED' }),
    );
  });

  it('rechaza si el equipo directo no está en estado EN_GARANTIA', async () => {
    const hw = new HardwareItemEntity(
      'hw-1',
      'SN-1',
      'cat-1',
      'loc-central',
      'comp-a',
      'EN_STOCK',
    );
    mockHwRepo.findById.mockResolvedValue(hw);

    await expect(
      resolveDirectUseCase.execute(
        'hw-1',
        { resolution: 'DE_BAJA', notes: 'Test' },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
