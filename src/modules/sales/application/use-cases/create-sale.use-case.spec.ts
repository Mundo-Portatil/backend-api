import { jest } from '@jest/globals';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { CreateSaleUseCase } from './create-sale.use-case';
import { CompanyEntity } from '../../../companies/domain/entities/company.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';
import { UserEntity } from '../../../users/domain/entities/user.entity';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { HardwareItemEntity } from '../../../hardware-items/domain/entities/hardware-item.entity';
import { QuantityStockEntity } from '../../../quantity-stock/domain/entities/quantity-stock.entity';

describe('CreateSaleUseCase', () => {
  let useCase: CreateSaleUseCase;
  let mockSaleRepo: any;
  let mockHwRepo: any;
  let mockQsRepo: any;
  let mockCatalogRepo: any;
  let mockCompanyRepo: any;
  let mockLocationRepo: any;
  let mockUserRepo: any;
  let mockTxManager: any;
  let mockAuditLog: any;

  const companyA = new CompanyEntity(
    'comp-a',
    'Mundo Portátil S.A.C.',
    '20601234567',
    'Av. Bolognesi 123',
    true,
    new Date(),
    new Date(),
    '952000111',
    'Garantía 12 meses',
  );
  const companyB = new CompanyEntity(
    'comp-b',
    'Tacna Tech S.A.C.',
    '20609999999',
    'Av. Grau 456',
    true,
    new Date(),
    new Date(),
  );
  const locCentral = new LocationEntity('loc-central', 'Almacén Central', 'ALMACEN_CENTRAL', true, new Date());
  const locPuesto = new LocationEntity('loc-puesto', 'Puesto 102', 'PUESTO', true, new Date());
  const seller = new UserEntity(
    'user-seller',
    'vendedor@mp.pe',
    'Carlos Vendedor',
    'hash',
    'VENDEDOR',
    true,
    new Date(),
    new Date(),
    'loc-puesto',
  );
  const catalogLaptop = new CatalogItemEntity(
    'cat-laptop',
    'NB-001',
    'Acer',
    'Nitro V15',
    'c1',
    'i5-13420H',
    '16GB',
    '512GB',
    'RTX 4050',
    '15.6"',
    true,
    2,
    false,
    true,
    new Date(),
  );
  const catalogMouse = new CatalogItemEntity(
    'cat-mouse',
    'MS-001',
    'Logitech',
    'M170',
    'c2',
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

  beforeEach(() => {
    mockSaleRepo = {
      findNextCorrelative: jest.fn<any>().mockResolvedValue(1),
      create: jest.fn<any>().mockImplementation(async (s: any) => {
        const comp = s.companyId === 'comp-b' ? companyB : companyA;
        return {
          ...s,
          id: 'sale-1',
          companyName: comp.name,
          companyRuc: comp.ruc,
          companyAddress: comp.address,
          locationName: locPuesto.name,
          sellerName: seller.name,
          registeredByName: 'Encargado',
          items: s.items.map((it: any, idx: number) => ({ ...it, id: `si-${idx}` })),
        };
      }),
    };
    mockHwRepo = {
      findById: jest.fn<any>(),
      update: jest.fn<any>().mockImplementation(async (hw: any) => hw),
    };
    mockQsRepo = {
      findByCatalogLocationAndCompany: jest.fn<any>(),
      findAll: jest.fn<any>(),
      upsert: jest.fn<any>().mockResolvedValue({}),
    };
    mockCatalogRepo = {
      findById: jest.fn<any>().mockImplementation(async (id: string) => {
        if (id === 'cat-laptop') return catalogLaptop;
        if (id === 'cat-mouse') return catalogMouse;
        return null;
      }),
    };
    mockCompanyRepo = {
      findById: jest.fn<any>().mockImplementation(async (id: string) => {
        if (id === 'comp-a') return companyA;
        if (id === 'comp-b') return companyB;
        return null;
      }),
    };
    mockLocationRepo = {
      findById: jest.fn<any>().mockImplementation(async (id: string) => {
        if (id === 'loc-central') return locCentral;
        if (id === 'loc-puesto') return locPuesto;
        return null;
      }),
    };
    mockUserRepo = {
      findById: jest.fn<any>().mockResolvedValue(seller),
    };
    mockTxManager = {
      runInTransaction: jest.fn<any>().mockImplementation(async (cb: any) => cb({})),
    };
    mockAuditLog = {
      record: jest.fn<any>().mockResolvedValue(undefined),
    };

    useCase = new CreateSaleUseCase(
      mockSaleRepo,
      mockHwRepo,
      mockQsRepo,
      mockCatalogRepo,
      mockCompanyRepo,
      mockLocationRepo,
      mockUserRepo,
      mockTxManager,
      mockAuditLog,
    );
  });

  it('rechaza con 403 si un VENDEDOR o TECNICO intenta registrar venta', async () => {
    await expect(
      useCase.execute(
        {
          receiptType: 'BOLETA',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          customerDocType: 'SIN_DOC',
          customerName: 'CLIENTES VARIOS',
          paymentMethod: 'EFECTIVO',
          items: [],
        },
        { id: 'user-seller', role: 'VENDEDOR' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('emite venta multi-ubicación con laptop en Almacén Central, mouse de regalo en Puesto y pase de terceros', async () => {
    const hwLaptop = new HardwareItemEntity(
      'hw-1',
      'SN-NITRO-001',
      'cat-laptop',
      'loc-central',
      'comp-a',
      'EN_STOCK',
    );
    const qsMouse = new QuantityStockEntity(
      'qs-mouse',
      'cat-mouse',
      'loc-puesto',
      'comp-a',
      10,
      15,
      new Date(),
    );

    mockHwRepo.findById.mockResolvedValue(hwLaptop);
    mockQsRepo.findByCatalogLocationAndCompany.mockResolvedValue(qsMouse);
    mockQsRepo.findAll.mockResolvedValue({
      items: [{ companyId: 'comp-a', stock: qsMouse }],
      total: 1,
    });

    const res = await useCase.execute(
      {
        receiptType: 'BOLETA',
        locationId: 'loc-puesto',
        sellerUserId: 'user-seller',
        customerDocType: 'DNI',
        customerDocNumber: '71234567',
        customerName: 'Juan Pérez',
        paymentMethod: 'MIXTO',
        paymentBreakdown: [
          { method: 'YAPE', amount: 1500 },
          { method: 'EFECTIVO', amount: 1500 },
        ],
        items: [
          {
            sourceLocationId: 'loc-central',
            hardwareItemId: 'hw-1',
            unitPrice: 2800,
          },
          {
            sourceLocationId: 'loc-puesto',
            catalogId: 'cat-mouse',
            quantity: 1,
            unitPrice: 0,
            isGift: true,
          },
          {
            isThirdPartyPass: true,
            passOriginStore: 'Puesto 115',
            passBrand: 'Kingston',
            passModel: 'Fury 16GB DDR5',
            serialNumber: 'SN-RAM-99',
            quantity: 1,
            unitPrice: 200,
            passAgreedCost: 150,
          },
        ],
      },
      { id: 'user-enc', role: 'ENCARGADO_ALMACEN' },
    );

    expect(res.receiptNumber).toBe('B001-00000001');
    expect(res.totalAmount).toBe(3000);
    expect(res.taxableAmount).toBe(2542.37);
    expect(res.igvAmount).toBe(457.63);
    expect(mockHwRepo.update).toHaveBeenCalledTimes(1);
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-laptop',
      'loc-central',
      'comp-a',
      -1,
      undefined,
      expect.anything(),
    );
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-puesto',
      'comp-a',
      -1,
      undefined,
      expect.anything(),
    );
    expect(mockAuditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'SALE_CREATED', module: 'sales' }),
    );
  });

  it('permite mezclar productos de distintas empresas y emite la boleta a la empresa de facturación elegida', async () => {
    const hwA = new HardwareItemEntity('hw-a', 'SN-A', 'cat-laptop', 'loc-central', 'comp-a', 'EN_STOCK');
    const hwB = new HardwareItemEntity('hw-b', 'SN-B', 'cat-laptop', 'loc-central', 'comp-b', 'EN_STOCK');
    mockHwRepo.findById.mockImplementation(async (id: string) => (id === 'hw-a' ? hwA : hwB));

    // Si hay múltiples empresas en los ítems y no se indica a qué empresa saldrá la boleta, exige companyId
    await expect(
      useCase.execute(
        {
          receiptType: 'BOLETA',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          paymentMethod: 'EFECTIVO',
          items: [
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-a', unitPrice: 2000 },
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-b', unitPrice: 2200 },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/empresa de facturación/);

    // Al elegir companyId = 'comp-b', la boleta sale a nombre de Tacna Tech S.A.C. y cada stock descuenta de su empresa real
    const res = await useCase.execute(
      {
        receiptType: 'BOLETA',
        companyId: 'comp-b',
        locationId: 'loc-puesto',
        sellerUserId: 'user-seller',
        paymentMethod: 'EFECTIVO',
        items: [
          { sourceLocationId: 'loc-central', hardwareItemId: 'hw-a', unitPrice: 2000 },
          { sourceLocationId: 'loc-central', hardwareItemId: 'hw-b', unitPrice: 2200 },
        ],
      },
      { id: 'user-admin', role: 'ADMIN' },
    );

    expect(res.companyId).toBe('comp-b');
    expect(res.companyName).toBe('Tacna Tech S.A.C.');
    expect(res.customerDocType).toBe('SIN_DOC');
    expect(res.customerName).toBe('');
    expect(mockSaleRepo.findNextCorrelative).toHaveBeenCalledWith('comp-b', 'B001', expect.anything());
    expect(mockQsRepo.upsert).toHaveBeenCalledWith('cat-laptop', 'loc-central', 'comp-a', -1, undefined, expect.anything());
    expect(mockQsRepo.upsert).toHaveBeenCalledWith('cat-laptop', 'loc-central', 'comp-b', -1, undefined, expect.anything());
  });

  it('en modo multiempresa (strictSingleCompany: false) descuenta stock cuantitativo y serializado de su empresa real y NO de la empresa emisora', async () => {
    const hwA = new HardwareItemEntity('hw-a', 'SN-A', 'cat-laptop', 'loc-central', 'comp-a', 'EN_STOCK');
    const qsMouseB = new QuantityStockEntity('qs-mouse-b', 'cat-mouse', 'loc-puesto', 'comp-b', 8, 15, new Date());
    mockHwRepo.findById.mockResolvedValue(hwA);
    mockQsRepo.findByCatalogLocationAndCompany.mockImplementation(
      async (_catId: string, _locId: string, compId: string) =>
        compId === 'comp-b' ? qsMouseB : null,
    );

    const res = await useCase.execute(
      {
        receiptType: 'BOLETA',
        companyId: 'comp-a',
        locationId: 'loc-puesto',
        sellerUserId: 'user-seller',
        paymentMethod: 'EFECTIVO',
        items: [
          { sourceLocationId: 'loc-central', hardwareItemId: 'hw-a', unitPrice: 2500 },
          {
            sourceLocationId: 'loc-puesto',
            catalogId: 'cat-mouse',
            companyId: 'comp-b',
            quantity: 2,
            unitPrice: 40,
          },
          {
            sourceLocationId: 'loc-puesto',
            catalogId: 'cat-mouse',
            companyId: 'comp-b',
            quantity: 1,
            unitPrice: 0,
            isGift: true,
          },
        ],
      },
      { id: 'user-admin', role: 'ADMIN' },
    );

    expect(res.companyId).toBe('comp-a');
    expect(res.totalAmount).toBe(2580);
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-laptop',
      'loc-central',
      'comp-a',
      -1,
      undefined,
      expect.anything(),
    );
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-mouse',
      'loc-puesto',
      'comp-b',
      -3,
      undefined,
      expect.anything(),
    );
  });

  it('en modo estricto (strictSingleCompany: true) bloquea mezclar distintas empresas o facturar con otra empresa', async () => {
    const strictUseCase = new CreateSaleUseCase(
      mockSaleRepo,
      mockHwRepo,
      mockQsRepo,
      mockCatalogRepo,
      mockCompanyRepo,
      mockLocationRepo,
      mockUserRepo,
      mockTxManager,
      mockAuditLog,
      {
        isStrictSingleCompany: () => true,
        getConfig: () => ({ strictSingleCompany: true }),
      },
    );

    const hwA = new HardwareItemEntity('hw-a', 'SN-A', 'cat-laptop', 'loc-central', 'comp-a', 'EN_STOCK');
    const hwB = new HardwareItemEntity('hw-b', 'SN-B', 'cat-laptop', 'loc-central', 'comp-b', 'EN_STOCK');
    mockHwRepo.findById.mockImplementation(async (id: string) => (id === 'hw-a' ? hwA : hwB));

    await expect(
      strictUseCase.execute(
        {
          receiptType: 'BOLETA',
          companyId: 'comp-a',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          paymentMethod: 'EFECTIVO',
          items: [
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-a', unitPrice: 2000 },
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-b', unitPrice: 2200 },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/mezclar productos de distintas empresas/);

    await expect(
      strictUseCase.execute(
        {
          receiptType: 'BOLETA',
          companyId: 'comp-b',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          paymentMethod: 'EFECTIVO',
          items: [
            { sourceLocationId: 'loc-central', hardwareItemId: 'hw-a', unitPrice: 2000 },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/empresa única/);
  });

  it('permite omitir tipo de documento y nombre de cliente, pero valida formato si se ingresa documento o pago MIXTO descuadrado', async () => {
    const fastFactura = await useCase.execute(
      {
        receiptType: 'FACTURA',
        companyId: 'comp-a',
        locationId: 'loc-puesto',
        sellerUserId: 'user-seller',
        paymentMethod: 'EFECTIVO',
        items: [
          {
            isThirdPartyPass: true,
            passOriginStore: 'Puesto 115',
            passBrand: 'HP',
            passModel: 'Mouse',
            unitPrice: 50,
          },
        ],
      },
      { id: 'user-admin', role: 'ADMIN' },
    );
    expect(fastFactura.receiptNumber).toBe('F001-00000001');
    expect(fastFactura.customerDocType).toBe('SIN_DOC');
    expect(fastFactura.customerDocNumber).toBeNull();
    expect(fastFactura.customerName).toBe('');

    await expect(
      useCase.execute(
        {
          receiptType: 'BOLETA',
          companyId: 'comp-a',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          customerDocType: 'DNI',
          customerDocNumber: '1234',
          paymentMethod: 'EFECTIVO',
          items: [
            {
              isThirdPartyPass: true,
              passOriginStore: 'Puesto 115',
              passBrand: 'HP',
              passModel: 'Mouse',
              unitPrice: 50,
            },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      useCase.execute(
        {
          receiptType: 'BOLETA',
          companyId: 'comp-a',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          paymentMethod: 'EFECTIVO',
          items: [
            {
              sourceLocationId: 'loc-central',
              hardwareItemId: 'hw-1',
              unitPrice: 0,
              isGift: false,
            },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/mayor a 0/);

    await expect(
      useCase.execute(
        {
          receiptType: 'NOTA_VENTA',
          companyId: 'comp-a',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          paymentMethod: 'MIXTO',
          paymentBreakdown: [{ method: 'EFECTIVO', amount: 40 }],
          items: [
            {
              isThirdPartyPass: true,
              passOriginStore: 'Puesto 115',
              passBrand: 'HP',
              passModel: 'Mouse',
              unitPrice: 50,
            },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('agrupa decrementos de QuantityStock cuando se venden múltiples serializados del mismo modelo, ubicación y empresa', async () => {
    const hw1 = new HardwareItemEntity('hw-1', 'SN-01', 'cat-laptop', 'loc-central', 'comp-a', 'EN_STOCK');
    const hw2 = new HardwareItemEntity('hw-2', 'SN-02', 'cat-laptop', 'loc-central', 'comp-a', 'EN_STOCK');
    mockHwRepo.findById.mockImplementation(async (id: string) => (id === 'hw-1' ? hw1 : hw2));

    await useCase.execute(
      {
        receiptType: 'BOLETA',
        locationId: 'loc-puesto',
        sellerUserId: 'user-seller',
        customerDocType: 'SIN_DOC',
        customerName: 'CLIENTES VARIOS',
        paymentMethod: 'EFECTIVO',
        items: [
          { sourceLocationId: 'loc-central', hardwareItemId: 'hw-1', unitPrice: 2500 },
          { sourceLocationId: 'loc-central', hardwareItemId: 'hw-2', unitPrice: 2500 },
        ],
      },
      { id: 'user-enc', role: 'ENCARGADO_ALMACEN' },
    );

    expect(mockHwRepo.update).toHaveBeenCalledTimes(2);
    expect(mockQsRepo.upsert).toHaveBeenCalledTimes(1);
    expect(mockQsRepo.upsert).toHaveBeenCalledWith(
      'cat-laptop',
      'loc-central',
      'comp-a',
      -2,
      undefined,
      expect.anything(),
    );
  });

  it('emite comprobante de Transferencia Gratuita (isFreeTransfer) con total 0, condición GRATUITO y exige referenceUnitValue > 0', async () => {
    const qsMouse = new QuantityStockEntity(
      'qs-mouse',
      'cat-mouse',
      'loc-puesto',
      'comp-a',
      10,
      15,
      new Date(),
    );
    mockQsRepo.findByCatalogLocationAndCompany.mockResolvedValue(qsMouse);

    await expect(
      useCase.execute(
        {
          receiptType: 'BOLETA',
          companyId: 'comp-a',
          locationId: 'loc-puesto',
          sellerUserId: 'user-seller',
          paymentMethod: 'EFECTIVO',
          isFreeTransfer: true,
          items: [
            {
              sourceLocationId: 'loc-puesto',
              catalogId: 'cat-mouse',
              companyId: 'comp-a',
              quantity: 1,
              unitPrice: 0,
              isGift: true,
            },
          ],
        },
        { id: 'user-admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow(/valor referencial/i);

    const freeSale = await useCase.execute(
      {
        receiptType: 'BOLETA',
        companyId: 'comp-a',
        locationId: 'loc-puesto',
        sellerUserId: 'user-seller',
        paymentMethod: 'EFECTIVO',
        isFreeTransfer: true,
        referenceSaleId: 'orig-sale-1',
        items: [
          {
            sourceLocationId: 'loc-puesto',
            catalogId: 'cat-mouse',
            companyId: 'comp-a',
            quantity: 1,
            unitPrice: 0,
            isGift: true,
            referenceUnitValue: 45,
          },
        ],
      },
      { id: 'user-admin', role: 'ADMIN' },
    );

    expect(freeSale.isFreeTransfer).toBe(true);
    expect(freeSale.paymentCondition).toBe('GRATUITO');
    expect(freeSale.totalAmount).toBe(0);
    expect(freeSale.taxableAmount).toBe(0);
    expect(freeSale.igvAmount).toBe(0);
    expect(freeSale.freeTransferLegend).toBe(
      'TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE',
    );
    expect(freeSale.items[0].referenceUnitValue).toBe(45);
  });
});
