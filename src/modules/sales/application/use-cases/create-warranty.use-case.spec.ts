import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { CreateWarrantyUseCase } from './create-warranty.use-case';
import { SaleEntity } from '../../domain/entities/sale.entity';
import { SaleItemEntity } from '../../domain/entities/sale-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { HardwareItemEntity } from '../../../hardware-items/domain/entities/hardware-item.entity';

describe('CreateWarrantyUseCase', () => {
  let useCase: CreateWarrantyUseCase;
  let mockSaleRepo: any;
  let mockWarrantyRepo: any;
  let mockCodeGen: any;
  let mockHwRepo: any;
  let mockQsRepo: any;
  let mockLocationRepo: any;
  let mockTxManager: any;
  let mockAuditLog: any;
  let mockCreateSaleUseCase: any;

  const locCentral = new LocationEntity('loc-central', 'Almacén Central', 'ALMACEN_CENTRAL', true, new Date());

  beforeEach(() => {
    mockSaleRepo = {
      findById: jest.fn<any>(),
      updateVoidStatus: jest.fn<any>().mockImplementation(async (s: any) => s),
    };
    mockWarrantyRepo = {
      findByOriginalSaleId: jest.fn<any>().mockResolvedValue(null),
      existsByCode: jest.fn<any>().mockResolvedValue(false),
      create: jest.fn<any>().mockImplementation(async (w: any) => ({
        ...w,
        id: 'war-1',
        originalReceiptNumber: 'B001-00000001',
        replacementReceiptNumber: w.replacementSaleId ? 'B001-00000002' : null,
        returnedSerialNumber: 'SN-DEFECT-01',
        processedByName: 'Admin',
        locationName: 'Almacén Central',
      })),
    };
    mockCodeGen = {
      generateCode: jest.fn<any>().mockResolvedValue('GAR-A1B2C3'),
    };
    mockHwRepo = {
      findById: jest.fn<any>(),
      update: jest.fn<any>().mockImplementation(async (hw: any) => hw),
    };
    mockQsRepo = {
      upsert: jest.fn<any>().mockResolvedValue({}),
    };
    mockLocationRepo = {
      findById: jest.fn<any>().mockResolvedValue(locCentral),
    };
    mockTxManager = {
      runInTransaction: jest.fn<any>().mockImplementation(async (cb: any) => cb({})),
    };
    mockAuditLog = {
      record: jest.fn<any>().mockResolvedValue(undefined),
    };
    mockCreateSaleUseCase = {
      validateAndPrefetchContext: jest.fn<any>().mockResolvedValue(undefined),
      executeWithinTransaction: jest.fn<any>(),
    };

    useCase = new CreateWarrantyUseCase(
      mockSaleRepo,
      mockWarrantyRepo,
      mockCodeGen,
      mockHwRepo,
      mockQsRepo,
      mockLocationRepo,
      mockTxManager,
      mockAuditLog,
      mockCreateSaleUseCase,
    );
  });

  const buildOriginalSale = () => {
    const laptopLine = new SaleItemEntity(
      'si-laptop',
      'sale-orig',
      'loc-central',
      'hw-defect',
      null,
      'cat-laptop',
      'Acer Nitro',
      'SN-DEFECT-01',
      'UND',
      1,
      2500,
      2500,
      false,
      false,
    );
    const mouseLine = new SaleItemEntity(
      'si-mouse',
      'sale-orig',
      'loc-puesto',
      null,
      'qs-mouse',
      'cat-mouse',
      'Logitech M170',
      null,
      'UND',
      1,
      0,
      0,
      true,
      false,
    );

    return new SaleEntity(
      'sale-orig',
      'BOLETA',
      'B001',
      1,
      'B001-00000001',
      'comp-a',
      'loc-puesto',
      'seller-1',
      'admin-1',
      'DNI',
      '71234567',
      'Juan Pérez',
      null,
      'CONTADO',
      null,
      2118.64,
      381.36,
      2500,
      'EFECTIVO',
      [{ method: 'EFECTIVO', amount: 2500 }],
      'EMITIDA',
      'PENDIENTE_ENVIO',
      'HASH-1',
      null,
      null,
      null,
      null,
      new Date(),
      new Date(),
      [laptopLine, mouseLine],
    );
  };

  it('procesa DEVOLUCION_DINERO anulando venta, pasando equipo a EN_GARANTIA y reingresando restockSaleItemIds', async () => {
    const origSale = buildOriginalSale();
    const hwDefect = new HardwareItemEntity(
      'hw-defect',
      'SN-DEFECT-01',
      'cat-laptop',
      'loc-central',
      'comp-a',
      'VENDIDO',
    );
    mockSaleRepo.findById.mockResolvedValue(origSale);
    mockHwRepo.findById.mockResolvedValue(hwDefect);

    const res = await useCase.execute(
      {
        type: 'DEVOLUCION_DINERO',
        originalSaleId: 'sale-orig',
        returnedHardwareItemId: 'hw-defect',
        reason: 'Pantalla con píxeles muertos',
        locationId: 'loc-central',
        restockSaleItemIds: ['si-mouse'],
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.code).toBe('GAR-A1B2C3');
    expect(res.refundAmount).toBe(2500);
    expect(res.extraChargedAmount).toBe(0);
    expect(mockSaleRepo.updateVoidStatus).toHaveBeenCalled();
    expect(mockHwRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EN_GARANTIA', locationId: 'loc-central' }),
      expect.anything(),
    );
    // Solo se reingresa el mouse (si-mouse); el equipo EN_GARANTIA no suma stock
    expect(mockQsRepo.upsert).toHaveBeenCalledTimes(1);
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-puesto',
      'comp-a',
      1,
      undefined,
      expect.anything(),
    );
  });

  it('procesa CAMBIO_EQUIPO calculando diferencia a cobrar cuando el reemplazo es más caro', async () => {
    const origSale = buildOriginalSale();
    const hwDefect = new HardwareItemEntity(
      'hw-defect',
      'SN-DEFECT-01',
      'cat-laptop',
      'loc-central',
      'comp-a',
      'VENDIDO',
    );
    mockSaleRepo.findById.mockResolvedValue(origSale);
    mockHwRepo.findById.mockResolvedValue(hwDefect);

    const replacementSale = new SaleEntity(
      'sale-repl',
      'BOLETA',
      'B001',
      2,
      'B001-00000002',
      'comp-a',
      'loc-puesto',
      'seller-1',
      'admin-1',
      'DNI',
      '71234567',
      'Juan Pérez',
      null,
      'CONTADO',
      null,
      2542.37,
      457.63,
      3000,
      'EFECTIVO',
      [{ method: 'EFECTIVO', amount: 3000 }],
      'EMITIDA',
      'PENDIENTE_ENVIO',
      'HASH-2',
      'sale-orig',
      null,
      null,
      null,
      new Date(),
      new Date(),
      [],
    );

    mockCreateSaleUseCase.executeWithinTransaction.mockResolvedValue({
      sale: replacementSale,
      hardwareItemIds: ['hw-repl'],
      serials: ['SN-REPL-01'],
      thirdPartyPassCount: 0,
    });

    const res = await useCase.execute(
      {
        type: 'CAMBIO_EQUIPO',
        originalSaleId: 'sale-orig',
        returnedHardwareItemId: 'hw-defect',
        reason: 'Cambio por modelo superior',
        locationId: 'loc-central',
        replacementSale: {
          receiptType: 'BOLETA',
          locationId: 'loc-puesto',
          sellerUserId: 'seller-1',
          customerDocType: 'DNI',
          customerDocNumber: '71234567',
          customerName: 'Juan Pérez',
          paymentMethod: 'EFECTIVO',
          items: [
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-repl', unitPrice: 3000 },
          ],
        },
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.replacementSaleId).toBe('sale-repl');
    expect(res.extraChargedAmount).toBe(500);
    expect(res.refundAmount).toBe(0);
  });

  it('reingresa ítem cuantitativo a la empresa real de su QuantityStock aunque la boleta haya salido a nombre de otra empresa', async () => {
    const origSale = buildOriginalSale();
    const hwDefect = new HardwareItemEntity(
      'hw-defect',
      'SN-DEFECT-01',
      'cat-laptop',
      'loc-central',
      'comp-a',
      'VENDIDO',
    );
    mockSaleRepo.findById.mockResolvedValue(origSale);
    mockHwRepo.findById.mockResolvedValue(hwDefect);
    mockQsRepo.findById = jest.fn<any>().mockResolvedValue({
      id: 'qs-mouse',
      catalogId: 'cat-mouse',
      locationId: 'loc-puesto',
      companyId: 'comp-b',
      quantity: 3,
    });

    await useCase.execute(
      {
        type: 'DEVOLUCION_DINERO',
        originalSaleId: 'sale-orig',
        returnedHardwareItemId: 'hw-defect',
        reason: 'Falla placa',
        locationId: 'loc-central',
        restockSaleItemIds: ['si-mouse'],
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(mockQsRepo.findById).toHaveBeenCalledWith('qs-mouse', expect.anything());
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-puesto',
      'comp-b',
      1,
      undefined,
      expect.anything(),
    );
  });

  it('rechaza si la boleta ya está anulada', async () => {
    const voided = buildOriginalSale().void('Previamente anulada', 'admin-1');
    mockSaleRepo.findById.mockResolvedValue(voided);

    await expect(
      useCase.execute(
        {
          type: 'DEVOLUCION_DINERO',
          originalSaleId: 'sale-orig',
          returnedHardwareItemId: 'hw-defect',
          reason: 'Falla',
          locationId: 'loc-central',
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
