import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { CreateWarrantyUseCase } from './create-warranty.use-case';
import { SaleEntity } from '../../domain/entities/sale.entity';
import { SaleItemEntity } from '../../domain/entities/sale-item.entity';
import { WarrantyReturnEntity } from '../../domain/entities/warranty-return.entity';
import { WarrantyReturnItemEntity } from '../../domain/entities/warranty-return-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { HardwareItemEntity } from '../../../hardware-items/domain/entities/hardware-item.entity';
import { QuantityStockEntity } from '../../../quantity-stock/domain/entities/quantity-stock.entity';

describe('CreateWarrantyUseCase', () => {
  let useCase: CreateWarrantyUseCase;
  let mockSaleRepo: any;
  let mockWarrantyRepo: any;
  let mockCreditNoteRepo: any;
  let mockCodeGen: any;
  let mockHwRepo: any;
  let mockQsRepo: any;
  let mockLocationRepo: any;
  let mockTxManager: any;
  let mockAuditLog: any;
  let mockCreateSaleUseCase: any;

  const locCentral = new LocationEntity(
    'loc-central',
    'Almacén Central',
    'ALMACEN_CENTRAL',
    true,
    new Date(),
  );
  const locPuesto = new LocationEntity(
    'loc-puesto',
    'Puesto 102',
    'PUESTO',
    true,
    new Date(),
  );

  beforeEach(() => {
    mockSaleRepo = {
      findById: jest.fn<any>(),
      updateReturnStatus: jest.fn<any>().mockImplementation(async (s: any) => s),
    };
    mockWarrantyRepo = {
      findAllByOriginalSaleId: jest.fn<any>().mockResolvedValue([]),
      existsByCode: jest.fn<any>().mockResolvedValue(false),
      create: jest.fn<any>().mockImplementation(async (w: any) => ({
        ...w,
        id: 'war-1',
        originalReceiptNumber: 'B001-00000001',
        replacementReceiptNumber: w.replacementSaleId ? 'B001-00000002' : null,
        freeTransferReceiptNumber: w.freeTransferSaleId ? 'B001-00000003' : null,
        creditNoteNumber: w.creditNoteId ? 'BC01-00000001' : null,
        processedByName: 'Admin',
        locationName: 'Almacén Central',
        items: (w.items ?? []).map((it: any, idx: number) => ({
          ...it,
          id: `wri-${idx + 1}`,
          warrantyReturnId: 'war-1',
        })),
      })),
    };
    mockCreditNoteRepo = {
      findNextCorrelative: jest.fn<any>().mockResolvedValue(1),
      create: jest.fn<any>().mockImplementation(async (cn: any) => ({
        ...cn,
        id: 'cn-1',
        companyName: 'Mundo Portátil S.A.C.',
        companyRuc: '20601234567',
        originalReceiptNumber: 'B001-00000001',
        issuedByName: 'Admin',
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
      findById: jest.fn<any>().mockResolvedValue(null),
      findByCatalogLocationAndCompany: jest.fn<any>().mockResolvedValue(null),
      upsert: jest.fn<any>().mockResolvedValue({}),
    };
    mockLocationRepo = {
      findById: jest.fn<any>().mockImplementation(async (id: string) => {
        if (id === 'loc-central') return locCentral;
        if (id === 'loc-puesto') return locPuesto;
        return null;
      }),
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
      mockCreditNoteRepo,
      mockCodeGen,
      mockHwRepo,
      mockQsRepo,
      mockLocationRepo,
      mockTxManager,
      mockAuditLog,
      mockCreateSaleUseCase,
    );
  });

  const buildOriginalSale = (extraItems: SaleItemEntity[] = []) => {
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
    const mouseGiftLine = new SaleItemEntity(
      'si-mouse-gift',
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

    const allItems = [laptopLine, mouseGiftLine, ...extraItems];
    const total = allItems.reduce((sum, it) => (it.isGift ? sum : sum + it.subtotal), 0);
    const taxable = Number((total / 1.18).toFixed(2));
    const igv = Number((total - taxable).toFixed(2));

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
      taxable,
      igv,
      total,
      'EFECTIVO',
      [{ method: 'EFECTIVO', amount: total }],
      'EMITIDA',
      'PENDIENTE_ENVIO',
      'HASH-1',
      null,
      null,
      null,
      null,
      new Date(),
      new Date(),
      allItems,
      'Mundo Portátil S.A.C.',
      '20601234567',
    );
  };

  it('Modalidad 1 (DEVOLUCION_DINERO total): anula comprobante, emite Nota de Crédito Cód. 06, pasa equipo a EN_GARANTIA y reingresa regalo sano', async () => {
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
        reason: 'Pantalla con píxeles muertos',
        locationId: 'loc-central',
        items: [
          { saleItemId: 'si-laptop', quantity: 1, disposition: 'EN_GARANTIA' },
          { saleItemId: 'si-mouse-gift', quantity: 1, disposition: 'REINGRESO_STOCK' },
        ],
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.code).toBe('GAR-A1B2C3');
    expect(res.refundAmount).toBe(2500);
    expect(res.extraChargedAmount).toBe(0);
    expect(res.creditNote?.creditNoteNumber).toBe('BC01-00000001');
    expect(res.creditNote?.reasonCode).toBe('DEVOLUCION_TOTAL');
    expect(res.creditNote?.sunatReasonCode).toBe('06');
    expect(mockSaleRepo.updateReturnStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ANULADA' }),
      expect.anything(),
    );
    expect(mockHwRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'EN_GARANTIA', locationId: 'loc-central' }),
      expect.anything(),
    );
    expect(mockQsRepo.upsert).toHaveBeenCalledTimes(1);
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-central',
      'comp-a',
      1,
      undefined,
      expect.anything(),
    );
  });

  it('Ajuste #3: un CAMBIO_MISMO_MODELO previo no reduce el saldo pagado vigente al decidir Parcial (07) vs Total (06)', async () => {
    const paidHeadsetLine = new SaleItemEntity(
      'si-headset',
      'sale-orig',
      'loc-puesto',
      null,
      'qs-headset',
      'cat-headset',
      'HyperX Cloud',
      null,
      'UND',
      1,
      200,
      200,
      false,
      false,
    );
    const origSale = buildOriginalSale([paidHeadsetLine]);

    // Garantía previa: CAMBIO_MISMO_MODELO sobre la laptop (el cliente conserva su laptop reemplazada pagada)
    const prevSameModelWarranty = new WarrantyReturnEntity(
      'war-prev',
      'GAR-PREV01',
      'CAMBIO_MISMO_MODELO',
      'sale-orig',
      null,
      null,
      null,
      null,
      'Canje previo',
      0,
      0,
      'admin-1',
      'loc-central',
      new Date(),
      [
        new WarrantyReturnItemEntity(
          'wri-prev',
          'war-prev',
          'si-laptop',
          'hw-defect',
          'cat-laptop',
          'comp-a',
          'Acer Nitro',
          'SN-DEFECT-01',
          1,
          2500,
          false,
          false,
          'EN_GARANTIA',
          'PENDIENTE',
        ),
      ],
    );

    mockSaleRepo.findById.mockResolvedValue(origSale);
    mockWarrantyRepo.findAllByOriginalSaleId.mockResolvedValue([prevSameModelWarranty]);

    // 1. Intentar devolver de nuevo la laptop ya reemplazada debe bloquearse por returnedQtyMap
    await expect(
      useCase.execute(
        {
          type: 'DEVOLUCION_DINERO',
          originalSaleId: 'sale-orig',
          reason: 'Intento duplicado',
          locationId: 'loc-central',
          items: [{ saleItemId: 'si-laptop', quantity: 1, disposition: 'EN_GARANTIA' }],
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/unidades disponibles/);

    // 2. Devolver el audífono pagado debe marcar DEVUELTA_PARCIAL y emitir Nota de Crédito Cód. 07 (NO 06)
    const res = await useCase.execute(
      {
        type: 'DEVOLUCION_DINERO',
        originalSaleId: 'sale-orig',
        reason: 'Devolución parcial del audífono',
        locationId: 'loc-central',
        items: [{ saleItemId: 'si-headset', quantity: 1, disposition: 'EN_GARANTIA' }],
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.refundAmount).toBe(200);
    expect(res.creditNote?.reasonCode).toBe('DEVOLUCION_POR_ITEM');
    expect(res.creditNote?.sunatReasonCode).toBe('07');
    expect(mockSaleRepo.updateReturnStatus).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'DEVUELTA_PARCIAL' }),
      expect.anything(),
    );
  });

  it('Modalidad 2 (CAMBIO_MISMO_MODELO): con strictSingleCompany=false permite reemplazo serializado y por cantidad de otra empresa descontando de la empresa real; con strictSingleCompany=true exige misma empresa', async () => {
    const paidMouseLine = new SaleItemEntity(
      'si-mouse-paid',
      'sale-orig',
      'loc-puesto',
      null,
      'qs-mouse-a',
      'cat-mouse',
      'Logitech M170',
      null,
      'UND',
      2,
      45,
      90,
      false,
      false,
    );
    const origSale = buildOriginalSale([paidMouseLine]);
    const hwDefect = new HardwareItemEntity(
      'hw-defect',
      'SN-DEFECT-01',
      'cat-laptop',
      'loc-central',
      'comp-a',
      'VENDIDO',
    );
    const hwOtherCompany = new HardwareItemEntity(
      'hw-repl-b',
      'SN-REPL-B',
      'cat-laptop',
      'loc-central',
      'comp-b',
      'EN_STOCK',
    );
    const qsMouseCompanyB = new QuantityStockEntity(
      'qs-mouse-b',
      'cat-mouse',
      'loc-puesto',
      'comp-b',
      5,
      15,
      new Date(),
    );

    mockSaleRepo.findById.mockResolvedValue(origSale);
    mockHwRepo.findById.mockImplementation(async (id: string) => {
      if (id === 'hw-defect') return hwDefect;
      if (id === 'hw-repl-b') return hwOtherCompany;
      return null;
    });
    mockQsRepo.findByCatalogLocationAndCompany.mockImplementation(
      async (_catId: string, _locId: string, compId: string) =>
        compId === 'comp-b' ? qsMouseCompanyB : null,
    );

    // 1. En modo strictSingleCompany = false (por defecto), permite entregar serie y stock cuantitativo de comp-b
    const res = await useCase.execute(
      {
        type: 'CAMBIO_MISMO_MODELO',
        originalSaleId: 'sale-orig',
        reason: 'Falla teclado y mouse',
        locationId: 'loc-central',
        items: [
          {
            saleItemId: 'si-laptop',
            quantity: 1,
            disposition: 'EN_GARANTIA',
            replacementHardwareItemId: 'hw-repl-b',
          },
          {
            saleItemId: 'si-mouse-paid',
            quantity: 2,
            disposition: 'EN_GARANTIA',
            replacementLocationId: 'loc-puesto',
            replacementCompanyId: 'comp-b',
          },
        ],
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.refundAmount).toBe(0);
    expect(res.extraChargedAmount).toBe(0);
    expect(res.creditNoteId).toBeNull();
    expect(mockSaleRepo.updateReturnStatus).not.toHaveBeenCalled();
    expect(mockCreditNoteRepo.create).not.toHaveBeenCalled();
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-laptop',
      'loc-central',
      'comp-b',
      -1,
      undefined,
      expect.anything(),
    );
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-puesto',
      'comp-b',
      -2,
      undefined,
      expect.anything(),
    );
    expect(res.items[0].replacementCompanyId).toBe('comp-b');
    expect(res.items[1].replacementCompanyId).toBe('comp-b');

    // 2. En modo strictSingleCompany = true, bloquea reemplazo de empresa distinta a originalSale.companyId
    const strictUseCase = new CreateWarrantyUseCase(
      mockSaleRepo,
      mockWarrantyRepo,
      mockCreditNoteRepo,
      mockCodeGen,
      mockHwRepo,
      mockQsRepo,
      mockLocationRepo,
      mockTxManager,
      mockAuditLog,
      mockCreateSaleUseCase,
      {
        isStrictSingleCompany: () => true,
        getConfig: () => ({ strictSingleCompany: true }),
      },
    );

    await expect(
      strictUseCase.execute(
        {
          type: 'CAMBIO_MISMO_MODELO',
          originalSaleId: 'sale-orig',
          reason: 'Falla teclado',
          locationId: 'loc-central',
          items: [
            {
              saleItemId: 'si-laptop',
              quantity: 1,
              disposition: 'EN_GARANTIA',
              replacementHardwareItemId: 'hw-repl-b',
            },
          ],
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/misma empresa/);

    await expect(
      strictUseCase.execute(
        {
          type: 'CAMBIO_MISMO_MODELO',
          originalSaleId: 'sale-orig',
          reason: 'Falla mouse',
          locationId: 'loc-central',
          items: [
            {
              saleItemId: 'si-mouse-paid',
              quantity: 1,
              disposition: 'EN_GARANTIA',
              replacementLocationId: 'loc-puesto',
              replacementCompanyId: 'comp-b',
            },
          ],
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/misma empresa/);
  });

  it('Modalidad 3 (CAMBIO_OTRO_MODELO con pago MIXTO): emite Nota de Crédito + nueva venta MIXTO, reingresa regalo sano a su empresa real y calcula diferencia', async () => {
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
    mockQsRepo.findById.mockResolvedValue(
      new QuantityStockEntity(
        'qs-mouse',
        'cat-mouse',
        'loc-puesto',
        'comp-b',
        4,
        15,
        new Date(),
      ),
    );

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
      'MIXTO',
      [
        { method: 'YAPE', amount: 2500 },
        { method: 'EFECTIVO', amount: 500 },
      ],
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
        type: 'CAMBIO_OTRO_MODELO',
        originalSaleId: 'sale-orig',
        reason: 'Cambio por modelo superior',
        locationId: 'loc-central',
        items: [
          { saleItemId: 'si-laptop', quantity: 1, disposition: 'EN_GARANTIA' },
          { saleItemId: 'si-mouse-gift', quantity: 1, disposition: 'REINGRESO_STOCK' },
        ],
        replacementSale: {
          receiptType: 'BOLETA',
          locationId: 'loc-puesto',
          sellerUserId: 'seller-1',
          customerDocType: 'DNI',
          customerDocNumber: '71234567',
          customerName: 'Juan Pérez',
          paymentMethod: 'MIXTO',
          paymentBreakdown: [
            { method: 'YAPE', amount: 2500 },
            { method: 'EFECTIVO', amount: 500 },
          ],
          items: [
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-repl', unitPrice: 3000 },
          ],
        },
      },
      { id: 'admin-1', role: 'ADMIN' },
    );

    expect(res.replacementSaleId).toBe('sale-repl');
    expect(res.creditNote?.creditNoteNumber).toBe('BC01-00000001');
    expect(res.extraChargedAmount).toBe(500);
    expect(res.refundAmount).toBe(0);
    // El regalo sano que pertenecía a comp-b reingresa a comp-b y NO a originalSale.companyId (comp-a)
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-central',
      'comp-b',
      1,
      undefined,
      expect.anything(),
    );
    expect(mockCreateSaleUseCase.validateAndPrefetchContext).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentMethod: 'MIXTO',
        paymentBreakdown: [
          { method: 'YAPE', amount: 2500 },
          { method: 'EFECTIVO', amount: 500 },
        ],
      }),
    );
  });

  it('rechaza si el comprobante original ya está anulado', async () => {
    const voided = buildOriginalSale().void('Previamente anulada', 'admin-1');
    mockSaleRepo.findById.mockResolvedValue(voided);

    await expect(
      useCase.execute(
        {
          type: 'DEVOLUCION_DINERO',
          originalSaleId: 'sale-orig',
          reason: 'Falla',
          locationId: 'loc-central',
          items: [{ saleItemId: 'si-laptop', quantity: 1, disposition: 'EN_GARANTIA' }],
        },
        { id: 'admin-1', role: 'ADMIN' },
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
