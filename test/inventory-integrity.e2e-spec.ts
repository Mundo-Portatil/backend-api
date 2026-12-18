import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { ItemStatus, LocationType, Role } from '@prisma/client';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  PASSWORD_HASHER,
  type PasswordHasherPort,
} from '../src/shared/domain/ports/password-hasher.port';
import { PrismaService } from '../src/shared/infrastructure/prisma/prisma.service';

jest.setTimeout(120000);

interface CatalogListItemDto {
  id: string;
  sku: string;
  brand: string;
  model: string;
  isSerialized: boolean;
  active: boolean;
  totalStock: number;
  centralStock: number;
  puestosStock: number;
}

interface CatalogDetailDto {
  item: {
    id: string;
    active: boolean;
    isSerialized: boolean;
  };
  totalStockOverall: number;
  stockSummary: Array<{
    locationId: string;
    locationType: LocationType;
    serializedCount: number;
    quantityCount: number;
    totalAvailable: number;
    companyBreakdown: Array<{
      companyId: string;
      quantity: number;
    }>;
  }>;
}

interface SaleLineResponse {
  id: string;
  itemId: string | null;
  catalogId: string | null;
  sourceLocationId: string | null;
  quantity: number;
  unitPrice: number;
  isGift: boolean;
  isThirdPartyPass: boolean;
}

interface SaleResponse {
  id: string;
  receiptNumber: string;
  companyId: string;
  locationId: string;
  status: string;
  originalSaleId: string | null;
  totalAmount: number;
  items: SaleLineResponse[];
}

describe('Inventory Integrity (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminToken: string;

  const runId = Date.now().toString();
  const prefix = `E2E_INT_${runId}`;
  const adminEmail = `${prefix.toLowerCase()}_admin@test.local`;
  const sellerEmail = `${prefix.toLowerCase()}_seller@test.local`;
  const passwordPlain = 'E2eIntegrity#2026';

  const createdUserIds: string[] = [];
  const createdLocationIds: string[] = [];
  const createdCompanyIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdCatalogIds: string[] = [];
  const serializedCatalogIds: string[] = [];
  const createdGiftKitIds: string[] = [];
  const createdTransferIds: string[] = [];
  const createdSaleIds: string[] = [];

  let centralLocationId = '';
  let puestoLocationId = '';
  let companyAId = '';
  let companyBId = '';
  let sellerUserId = '';
  let laptopCatalogId = '';
  let mochilaCatalogId = '';
  let mouseCatalogId = '';
  let giftKitId = '';

  const serials = {
    lapA1: `${prefix}-LAP-A1`,
    lapA2: `${prefix}-LAP-A2`,
    lapA3: `${prefix}-LAP-A3`,
    lapA4: `${prefix}-LAP-A4`,
    lapA5: `${prefix}-LAP-A5`,
    lapB1: `${prefix}-LAP-B1`,
    mocA1: `${prefix}-MOC-A1`,
    mocA2: `${prefix}-MOC-A2`,
    mocA3: `${prefix}-MOC-A3`,
  };

  const hwIds = new Map<string, string>();

  async function assertInventoryIntegrity(): Promise<void> {
    if (createdCatalogIds.length === 0) return;

    const stocks = await prisma.quantityStock.findMany({
      where: { catalogId: { in: createdCatalogIds } },
      include: { location: { select: { id: true, type: true, active: true } } },
    });

    // 1. Ningún QuantityStock negativo
    for (const stock of stocks) {
      expect(stock.quantity).toBeGreaterThanOrEqual(0);
    }

    // 2. Para modelos serializados, EN_STOCK agrupado por (catalogId, locationId, companyId)
    //    debe coincidir exactamente con QuantityStock.quantity
    if (serializedCatalogIds.length > 0) {
      const groupedHardware = await prisma.hardwareItem.groupBy({
        by: ['catalogId', 'locationId', 'companyId'],
        where: {
          catalogId: { in: serializedCatalogIds },
          status: ItemStatus.EN_STOCK,
        },
        _count: { id: true },
      });

      const hardwareCountByTuple = new Map<string, number>();
      for (const grp of groupedHardware) {
        hardwareCountByTuple.set(
          `${grp.catalogId}:${grp.locationId}:${grp.companyId}`,
          grp._count.id,
        );
      }

      const serializedStocks = stocks.filter((s) =>
        serializedCatalogIds.includes(s.catalogId),
      );
      const stockQtyByTuple = new Map<string, number>();
      for (const s of serializedStocks) {
        const key = `${s.catalogId}:${s.locationId}:${s.companyId}`;
        stockQtyByTuple.set(key, s.quantity);
        expect(s.quantity).toBe(hardwareCountByTuple.get(key) ?? 0);
      }

      for (const [key, count] of hardwareCountByTuple.entries()) {
        expect(stockQtyByTuple.has(key)).toBe(true);
        expect(stockQtyByTuple.get(key)).toBe(count);
      }
    }

    // 3. Coincidencia entre QuantityStock real y GET /catalog + GET /catalog/:id
    const expectedByCatalog = new Map<
      string,
      { central: number; puestos: number; total: number }
    >();
    for (const cid of createdCatalogIds) {
      expectedByCatalog.set(cid, { central: 0, puestos: 0, total: 0 });
    }

    for (const s of stocks) {
      if (!s.location.active) continue;
      const acc = expectedByCatalog.get(s.catalogId)!;
      if (s.location.type === LocationType.ALMACEN_CENTRAL) {
        acc.central += s.quantity;
      } else if (s.location.type === LocationType.PUESTO) {
        acc.puestos += s.quantity;
      }
      acc.total = acc.central + acc.puestos;
    }

    const listRes = await request(app.getHttpServer())
      .get('/catalog')
      .query({ search: prefix, limit: 100 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const listItems = listRes.body.items as CatalogListItemDto[];
    for (const cid of createdCatalogIds) {
      const expected = expectedByCatalog.get(cid)!;
      const listed = listItems.find((item) => item.id === cid);
      expect(listed).toBeDefined();
      expect(listed!.centralStock).toBe(expected.central);
      expect(listed!.puestosStock).toBe(expected.puestos);
      expect(listed!.totalStock).toBe(expected.total);

      const detailRes = await request(app.getHttpServer())
        .get(`/catalog/${cid}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      const detail = detailRes.body as CatalogDetailDto;
      expect(detail.totalStockOverall).toBe(expected.total);

      const detailCentral = detail.stockSummary
        .filter((row) => row.locationType === LocationType.ALMACEN_CENTRAL)
        .reduce((sum, row) => sum + row.totalAvailable, 0);
      const detailPuestos = detail.stockSummary
        .filter((row) => row.locationType === LocationType.PUESTO)
        .reduce((sum, row) => sum + row.totalAvailable, 0);

      expect(detailCentral).toBe(expected.central);
      expect(detailPuestos).toBe(expected.puestos);
    }
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    const passwordHasher = app.get<PasswordHasherPort>(PASSWORD_HASHER);
    const hashedPassword = await passwordHasher.hash(passwordPlain);

    // Usuario ADMIN temporal aislado para ejecutar toda la suite E2E
    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        name: `${prefix} Admin`,
        password: hashedPassword,
        role: Role.ADMIN,
        active: true,
      },
    });
    createdUserIds.push(adminUser.id);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: adminEmail, password: passwordPlain })
      .expect(201);
    adminToken = loginRes.body.access_token as string;
    expect(adminToken).toBeTruthy();

    // Crear ubicaciones de prueba (createdAt desc hace que POST /inventory/inbound elija centralLocationId)
    const puestoRes = await request(app.getHttpServer())
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `${prefix}_PUESTO_101`, type: LocationType.PUESTO })
      .expect(201);
    puestoLocationId = puestoRes.body.id as string;
    createdLocationIds.push(puestoLocationId);

    const centralRes = await request(app.getHttpServer())
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `${prefix}_ALMACEN_CENTRAL`, type: LocationType.ALMACEN_CENTRAL })
      .expect(201);
    centralLocationId = centralRes.body.id as string;
    createdLocationIds.push(centralLocationId);

    // Crear vendedor temporal
    const sellerRes = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: sellerEmail,
        name: `${prefix} Vendedor`,
        password: passwordPlain,
        role: Role.ENCARGADO_ALMACEN,
        locationId: centralLocationId,
      })
      .expect(201);
    sellerUserId = sellerRes.body.id as string;
    createdUserIds.push(sellerUserId);

    // Crear 2 empresas de facturación aisladas con RUC sintético de 11 dígitos
    const suffix8 = runId.slice(-8).padStart(8, '0');
    const compARes = await request(app.getHttpServer())
      .post('/companies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `${prefix}_EMPRESA_A S.A.C.`,
        ruc: `91${suffix8}1`,
        address: 'Av. Prueba E2E 100',
        phone: '952111000',
        receiptTerms: 'Garantía E2E',
      })
      .expect(201);
    companyAId = compARes.body.id as string;
    createdCompanyIds.push(companyAId);

    const compBRes = await request(app.getHttpServer())
      .post('/companies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `${prefix}_EMPRESA_B E.I.R.L.`,
        ruc: `92${suffix8}2`,
        address: 'Av. Prueba E2E 200',
      })
      .expect(201);
    companyBId = compBRes.body.id as string;
    createdCompanyIds.push(companyBId);

    // Crear categorías de prueba
    const catLaptopRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `${prefix}_LAPTOP` })
      .expect(201);
    createdCategoryIds.push(catLaptopRes.body.id as string);

    const catAccRes = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `${prefix}_ACCESORIO` })
      .expect(201);
    createdCategoryIds.push(catAccRes.body.id as string);

    // Crear modelos maestros (2 serializados, 1 por cantidad)
    const laptopRes = await request(app.getHttpServer())
      .post('/catalog')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `${prefix}-LAP-01`,
        brand: 'Lenovo',
        model: `${prefix} LOQ 15`,
        categoryId: catLaptopRes.body.id,
        isSerialized: true,
        minStockThreshold: 1,
      })
      .expect(201);
    laptopCatalogId = laptopRes.body.id as string;
    createdCatalogIds.push(laptopCatalogId);
    serializedCatalogIds.push(laptopCatalogId);

    const mochilaRes = await request(app.getHttpServer())
      .post('/catalog')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `${prefix}-MOC-01`,
        brand: 'Targus',
        model: `${prefix} Mochila Pro`,
        categoryId: catAccRes.body.id,
        isSerialized: true,
        minStockThreshold: 1,
      })
      .expect(201);
    mochilaCatalogId = mochilaRes.body.id as string;
    createdCatalogIds.push(mochilaCatalogId);
    serializedCatalogIds.push(mochilaCatalogId);

    const mouseRes = await request(app.getHttpServer())
      .post('/catalog')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: `${prefix}-MOU-01`,
        brand: 'Logitech',
        model: `${prefix} M170`,
        categoryId: catAccRes.body.id,
        isSerialized: false,
        minStockThreshold: 2,
      })
      .expect(201);
    mouseCatalogId = mouseRes.body.id as string;
    createdCatalogIds.push(mouseCatalogId);

    // Crear Kit de Regalo con 1 mouse (cantidad) + 1 mochila (serializada)
    const kitRes = await request(app.getHttpServer())
      .post('/gift-kits')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `${prefix}_KIT_REGALO`,
        description: 'Kit E2E Mouse + Mochila',
        active: true,
        items: [
          { catalogId: mouseCatalogId, quantity: 1 },
          { catalogId: mochilaCatalogId, quantity: 1 },
        ],
      })
      .expect(201);
    giftKitId = kitRes.body.id as string;
    createdGiftKitIds.push(giftKitId);

    await assertInventoryIntegrity();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        // Eliminar estrictamente datos de prueba respetando orden de llaves foráneas
        const relatedSales = await prisma.sale.findMany({
          where: {
            OR: [
              ...(createdSaleIds.length ? [{ id: { in: createdSaleIds } }] : []),
              ...(createdCompanyIds.length ? [{ companyId: { in: createdCompanyIds } }] : []),
            ],
          },
          select: { id: true },
        });
        const allSaleIds = [...new Set([...createdSaleIds, ...relatedSales.map((s) => s.id)])];

        if (allSaleIds.length || createdUserIds.length) {
          await prisma.warrantyReturn.deleteMany({
            where: {
              OR: [
                ...(allSaleIds.length ? [{ originalSaleId: { in: allSaleIds } }] : []),
                ...(allSaleIds.length ? [{ replacementSaleId: { in: allSaleIds } }] : []),
                ...(allSaleIds.length ? [{ freeTransferSaleId: { in: allSaleIds } }] : []),
                ...(createdUserIds.length ? [{ processedByUserId: { in: createdUserIds } }] : []),
              ],
            },
          });
        }

        if (allSaleIds.length || createdCompanyIds.length || createdUserIds.length) {
          await prisma.creditNote.deleteMany({
            where: {
              OR: [
                ...(allSaleIds.length ? [{ originalSaleId: { in: allSaleIds } }] : []),
                ...(createdCompanyIds.length ? [{ companyId: { in: createdCompanyIds } }] : []),
                ...(createdUserIds.length ? [{ issuedByUserId: { in: createdUserIds } }] : []),
              ],
            },
          });
        }

        if (allSaleIds.length) {
          await prisma.sale.updateMany({
            where: { id: { in: allSaleIds } },
            data: { originalSaleId: null, referenceSaleId: null },
          });
          await prisma.saleItem.deleteMany({ where: { saleId: { in: allSaleIds } } });
          await prisma.sale.deleteMany({ where: { id: { in: allSaleIds } } });
        }

        if (createdGiftKitIds.length) {
          await prisma.giftKitItem.deleteMany({ where: { giftKitId: { in: createdGiftKitIds } } });
          await prisma.giftKit.deleteMany({ where: { id: { in: createdGiftKitIds } } });
        }

        const relatedTransfers = await prisma.internalTransfer.findMany({
          where: {
            OR: [
              ...(createdTransferIds.length ? [{ id: { in: createdTransferIds } }] : []),
              ...(createdUserIds.length ? [{ createdById: { in: createdUserIds } }] : []),
            ],
          },
          select: { id: true },
        });
        const allTransferIds = [
          ...new Set([...createdTransferIds, ...relatedTransfers.map((t) => t.id)]),
        ];

        if (allTransferIds.length) {
          await prisma.internalTransferItem.deleteMany({
            where: { transferId: { in: allTransferIds } },
          });
          await prisma.internalTransfer.deleteMany({
            where: { id: { in: allTransferIds } },
          });
        }

        if (createdCatalogIds.length || createdCompanyIds.length) {
          await prisma.hardwareItem.deleteMany({
            where: {
              OR: [
                ...(createdCatalogIds.length ? [{ catalogId: { in: createdCatalogIds } }] : []),
                ...(createdCompanyIds.length ? [{ companyId: { in: createdCompanyIds } }] : []),
              ],
            },
          });
          await prisma.quantityStock.deleteMany({
            where: {
              OR: [
                ...(createdCatalogIds.length ? [{ catalogId: { in: createdCatalogIds } }] : []),
                ...(createdCompanyIds.length ? [{ companyId: { in: createdCompanyIds } }] : []),
              ],
            },
          });
        }

        if (createdCatalogIds.length) {
          await prisma.productCatalog.deleteMany({ where: { id: { in: createdCatalogIds } } });
        }
        if (createdCategoryIds.length) {
          await prisma.componentCategory.deleteMany({ where: { id: { in: createdCategoryIds } } });
        }
        if (createdUserIds.length) {
          await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
          await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
        }
        if (createdLocationIds.length) {
          await prisma.location.deleteMany({ where: { id: { in: createdLocationIds } } });
        }
        if (createdCompanyIds.length) {
          await prisma.company.deleteMany({ where: { id: { in: createdCompanyIds } } });
        }
      }
    } finally {
      if (app) {
        await app.close();
      }
    }
  });

  it('Escenario 1: Ingreso unificado sobre modelos nuevos y existentes suma QuantityStock sin sobreescribir', async () => {
    // Primer ingreso: 4 laptops (3 empresa A, 1 empresa B), 3 mochilas (A), 10 mouses (A)
    const inbound1 = await request(app.getHttpServer())
      .post('/inventory/inbound')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          {
            catalogId: laptopCatalogId,
            quantity: 4,
            hasSerialNumbers: true,
            purchasePrice: 2100,
            serialEntries: [
              { serialNumber: serials.lapA1, companyId: companyAId, color: 'Gris' },
              { serialNumber: serials.lapA2, companyId: companyAId, color: 'Gris' },
              { serialNumber: serials.lapA3, companyId: companyAId, color: 'Negro' },
              { serialNumber: serials.lapB1, companyId: companyBId, color: 'Plata' },
            ],
          },
          {
            catalogId: mochilaCatalogId,
            quantity: 3,
            hasSerialNumbers: true,
            purchasePrice: 60,
            serialEntries: [
              { serialNumber: serials.mocA1, companyId: companyAId },
              { serialNumber: serials.mocA2, companyId: companyAId },
              { serialNumber: serials.mocA3, companyId: companyAId },
            ],
          },
          {
            catalogId: mouseCatalogId,
            quantity: 10,
            hasSerialNumbers: false,
            companyId: companyAId,
            purchasePrice: 25,
          },
        ],
        notes: `${prefix} Ingreso 1`,
      })
      .expect(201);

    expect(inbound1.body.locationId).toBe(centralLocationId);

    // Segundo ingreso sobre los mismos modelos: +2 laptops A (total 5 A + 1 B = 6), +5 mouses A (15), +4 mouses B (4)
    await request(app.getHttpServer())
      .post('/inventory/inbound')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          {
            catalogId: laptopCatalogId,
            quantity: 2,
            hasSerialNumbers: true,
            purchasePrice: 2150,
            serialEntries: [
              { serialNumber: serials.lapA4, companyId: companyAId },
              { serialNumber: serials.lapA5, companyId: companyAId },
            ],
          },
          {
            catalogId: mouseCatalogId,
            quantity: 5,
            hasSerialNumbers: false,
            companyId: companyAId,
            purchasePrice: 25,
          },
        ],
        notes: `${prefix} Ingreso 2A`,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/inventory/inbound')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          {
            catalogId: mouseCatalogId,
            quantity: 4,
            hasSerialNumbers: false,
            companyId: companyBId,
            purchasePrice: 26,
          },
        ],
        notes: `${prefix} Ingreso 2B`,
      })
      .expect(201);

    const hwRecords = await prisma.hardwareItem.findMany({
      where: { catalogId: { in: [laptopCatalogId, mochilaCatalogId] } },
    });
    for (const hw of hwRecords) {
      hwIds.set(hw.serialNumber, hw.id);
    }

    const catalogList = await request(app.getHttpServer())
      .get('/catalog')
      .query({ search: prefix, limit: 100 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const items = catalogList.body.items as CatalogListItemDto[];
    expect(items.find((i) => i.id === laptopCatalogId)?.totalStock).toBe(6);
    expect(items.find((i) => i.id === mochilaCatalogId)?.totalStock).toBe(3);
    expect(items.find((i) => i.id === mouseCatalogId)?.totalStock).toBe(19);

    await assertInventoryIntegrity();
  });

  it('Escenario 2: Edición de serie (sede + empresa) y baja lógica con rechazo a doble baja', async () => {
    const originStockBefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    expect(originStockBefore.quantity).toBe(5);

    // Cambiar lapA5 de (central, companyA) a (puesto, companyB)
    const lapA5Id = hwIds.get(serials.lapA5)!;
    const patchRes = await request(app.getHttpServer())
      .patch(`/hardware-items/${lapA5Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ locationId: puestoLocationId, companyId: companyBId })
      .expect(200);
    expect(patchRes.body.locationId).toBe(puestoLocationId);
    expect(patchRes.body.companyId).toBe(companyBId);

    const originStockAfterPatch = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    const destStockAfterPatch = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: puestoLocationId,
          companyId: companyBId,
        },
      },
    });
    expect(originStockAfterPatch.quantity).toBe(4);
    expect(originStockAfterPatch.lastInboundAt.getTime()).toBe(
      originStockBefore.lastInboundAt.getTime(),
    );
    expect(destStockAfterPatch.quantity).toBe(1);

    // Dar de baja lógica lapA4 en (central, companyA) -> quantity 4 -> 3
    const lapA4Id = hwIds.get(serials.lapA4)!;
    const decommRes = await request(app.getHttpServer())
      .patch(`/hardware-items/${lapA4Id}/decommission`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Falla física detectada en almacén E2E' })
      .expect(200);
    expect(decommRes.body.status).toBe('DE_BAJA');

    const stockAfterDecomm = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    expect(stockAfterDecomm.quantity).toBe(3);

    // Segunda baja sobre misma serie debe fallar con 400
    await request(app.getHttpServer())
      .patch(`/hardware-items/${lapA4Id}/decommission`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Intento duplicado de baja' })
      .expect(400);

    await assertInventoryIntegrity();
  });

  it('Escenario 3: Ajuste manual (+/-), bloqueo en serializados y fusión atómica por cambio de empresa', async () => {
    const mouseABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    expect(mouseABefore.quantity).toBe(15);

    // Ajuste positivo 15 -> 18
    const posRes = await request(app.getHttpServer())
      .patch('/quantity-stock/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        catalogId: mouseCatalogId,
        locationId: centralLocationId,
        companyId: companyAId,
        newQuantity: 18,
        reason: 'Conteo físico positivo E2E',
      })
      .expect(200);
    expect(posRes.body.quantity).toBe(18);

    // Ajuste negativo 18 -> 12
    const negRes = await request(app.getHttpServer())
      .patch('/quantity-stock/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        catalogId: mouseCatalogId,
        locationId: centralLocationId,
        companyId: companyAId,
        newQuantity: 12,
        reason: 'Merma física E2E',
      })
      .expect(200);
    expect(negRes.body.quantity).toBe(12);

    const mouseAAfterAdjust = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseABefore.id },
    });
    expect(mouseAAfterAdjust.lastInboundAt.getTime()).toBe(
      mouseABefore.lastInboundAt.getTime(),
    );

    // Bloqueo al ajustar manualmente un modelo serializado con unidades en stock
    await request(app.getHttpServer())
      .patch('/quantity-stock/adjust')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        catalogId: laptopCatalogId,
        locationId: centralLocationId,
        companyId: companyAId,
        newQuantity: 99,
        reason: 'Debe rechazarse',
      })
      .expect(400);

    // Fusión atómica: reasignar fila de empresa B (qty 4) hacia empresa A (qty 12) => 16 y elimina fila origen
    const mouseB = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyBId,
        },
      },
    });
    expect(mouseB.quantity).toBe(4);

    const mergeRes = await request(app.getHttpServer())
      .patch(`/quantity-stock/${mouseB.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ companyId: companyAId })
      .expect(200);
    expect(mergeRes.body.quantity).toBe(16);
    expect(mergeRes.body.companyId).toBe(companyAId);

    const deletedSource = await prisma.quantityStock.findUnique({
      where: { id: mouseB.id },
    });
    expect(deletedSource).toBeNull();

    await assertInventoryIntegrity();
  });

  it('Escenario 4: Traslados directos ida y vuelta mantienen totalStock constante', async () => {
    const beforeCatalog = await request(app.getHttpServer())
      .get('/catalog')
      .query({ search: prefix, limit: 100 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const beforeItems = beforeCatalog.body.items as CatalogListItemDto[];
    const laptopTotalBefore = beforeItems.find((i) => i.id === laptopCatalogId)!.totalStock;
    const mochilaTotalBefore = beforeItems.find((i) => i.id === mochilaCatalogId)!.totalStock;
    const mouseTotalBefore = beforeItems.find((i) => i.id === mouseCatalogId)!.totalStock;

    // Central -> Puesto: 1 laptop (lapA3), 2 mochilas (mocA1, mocA2), 6 mouses (A)
    const outboundRes = await request(app.getHttpServer())
      .post('/transfers/direct')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fromLocationId: centralLocationId,
        toLocationId: puestoLocationId,
        hardwareItemIds: [
          hwIds.get(serials.lapA3)!,
          hwIds.get(serials.mocA1)!,
          hwIds.get(serials.mocA2)!,
        ],
        quantities: [{ catalogId: mouseCatalogId, companyId: companyAId, quantity: 6 }],
        notes: `${prefix} Abastecimiento puesto`,
      })
      .expect(201);
    createdTransferIds.push(outboundRes.body.id as string);

    const midCatalog = await request(app.getHttpServer())
      .get('/catalog')
      .query({ search: prefix, limit: 100 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const midItems = midCatalog.body.items as CatalogListItemDto[];
    const midLaptop = midItems.find((i) => i.id === laptopCatalogId)!;
    const midMochila = midItems.find((i) => i.id === mochilaCatalogId)!;
    const midMouse = midItems.find((i) => i.id === mouseCatalogId)!;

    expect(midLaptop.totalStock).toBe(laptopTotalBefore);
    expect(midLaptop.centralStock).toBe(3); // lapA1, lapA2 (A) + lapB1 (B)
    expect(midLaptop.puestosStock).toBe(2); // lapA3 (A) + lapA5 (B)
    expect(midMochila.totalStock).toBe(mochilaTotalBefore);
    expect(midMochila.centralStock).toBe(1);
    expect(midMochila.puestosStock).toBe(2);
    expect(midMouse.totalStock).toBe(mouseTotalBefore);
    expect(midMouse.centralStock).toBe(10);
    expect(midMouse.puestosStock).toBe(6);

    // Devolución parcial Puesto -> Central: 1 mochila (mocA2) + 2 mouses (A)
    const returnRes = await request(app.getHttpServer())
      .post('/transfers/direct')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fromLocationId: puestoLocationId,
        toLocationId: centralLocationId,
        hardwareItemIds: [hwIds.get(serials.mocA2)!],
        quantities: [{ catalogId: mouseCatalogId, companyId: companyAId, quantity: 2 }],
        notes: `${prefix} Devolución parcial`,
      })
      .expect(201);
    createdTransferIds.push(returnRes.body.id as string);

    const afterCatalog = await request(app.getHttpServer())
      .get('/catalog')
      .query({ search: prefix, limit: 100 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const afterItems = afterCatalog.body.items as CatalogListItemDto[];
    const afterMochila = afterItems.find((i) => i.id === mochilaCatalogId)!;
    const afterMouse = afterItems.find((i) => i.id === mouseCatalogId)!;

    expect(afterMochila.totalStock).toBe(mochilaTotalBefore);
    expect(afterMochila.centralStock).toBe(2);
    expect(afterMochila.puestosStock).toBe(1); // mocA1 queda en puesto
    expect(afterMouse.totalStock).toBe(mouseTotalBefore);
    expect(afterMouse.centralStock).toBe(12);
    expect(afterMouse.puestosStock).toBe(4); // 4 mouses quedan en puesto

    await assertInventoryIntegrity();
  });

  it('Escenario 5: GET /sales/config y Venta multi-empresa (strictSingleCompany=false) descontando cada QuantityStock de su empresa real', async () => {
    const configRes = await request(app.getHttpServer())
      .get('/sales/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(configRes.body).toEqual({ strictSingleCompany: false });

    // Ingresar lote de 6 mouses perteneciente a Empresa B en Almacén Central (purchasePrice = 27)
    await request(app.getHttpServer())
      .post('/inventory/inbound')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          {
            catalogId: mouseCatalogId,
            quantity: 6,
            hasSerialNumbers: false,
            companyId: companyBId,
            purchasePrice: 27,
          },
        ],
        notes: `${prefix} Lote Mouse Empresa B`,
      })
      .expect(201);

    const lapA1Id = hwIds.get(serials.lapA1)!; // central, companyA
    const lapB1Id = hwIds.get(serials.lapB1)!; // central, companyB
    const lapA5Id = hwIds.get(serials.lapA5)!; // puesto, companyB
    const mocA1Id = hwIds.get(serials.mocA1)!; // puesto, companyA

    // 1. Mezclar empresas sin elegir companyId de facturación debe rechazarse con 400 sin tocar stock
    await request(app.getHttpServer())
      .post('/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        receiptType: 'BOLETA',
        locationId: centralLocationId,
        sellerUserId,
        customerDocType: 'SIN_DOC',
        customerName: 'Cliente Sin Empresa Facturación',
        paymentMethod: 'EFECTIVO',
        items: [
          {
            sourceLocationId: centralLocationId,
            hardwareItemId: lapA1Id,
            quantity: 1,
            unitPrice: 2500,
          },
          {
            sourceLocationId: centralLocationId,
            hardwareItemId: lapB1Id,
            quantity: 1,
            unitPrice: 2400,
          },
        ],
      })
      .expect(400);

    await assertInventoryIntegrity();

    const lapCentralABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    const mouseCentralABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    const mouseCentralBBefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyBId,
        },
      },
    });
    const mochilaPuestoABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mochilaCatalogId,
          locationId: puestoLocationId,
          companyId: companyAId,
        },
      },
    });

    // 2. Venta multi-empresa emitida por Empresa A conteniendo:
    //    - Laptop de Empresa A (S/ 2500)
    //    - Mouse por cantidad x2 de Empresa B (S/ 50 c/u = S/ 100)
    //    - Mouse regalo x1 de Empresa B (S/ 0)
    //    - Mochila regalo serializada de Empresa A en Puesto (S/ 0)
    //    - Pase de terceros (S/ 80)
    const saleMultiRes = await request(app.getHttpServer())
      .post('/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        receiptType: 'BOLETA',
        companyId: companyAId,
        locationId: centralLocationId,
        sellerUserId,
        customerDocType: 'DNI',
        customerDocNumber: '71234567',
        customerName: 'Cliente Multi-Empresa E2E',
        paymentMethod: 'EFECTIVO',
        observation: 'Venta multi-empresa con regalo y pase',
        items: [
          {
            sourceLocationId: centralLocationId,
            hardwareItemId: lapA1Id,
            quantity: 1,
            unitPrice: 2500,
            isGift: false,
          },
          {
            sourceLocationId: centralLocationId,
            catalogId: mouseCatalogId,
            companyId: companyBId,
            quantity: 2,
            unitPrice: 50,
            isGift: false,
          },
          {
            sourceLocationId: centralLocationId,
            catalogId: mouseCatalogId,
            companyId: companyBId,
            quantity: 1,
            unitPrice: 0,
            isGift: true,
          },
          {
            sourceLocationId: puestoLocationId,
            hardwareItemId: mocA1Id,
            quantity: 1,
            unitPrice: 0,
            isGift: true,
          },
          {
            isThirdPartyPass: true,
            passOriginStore: 'Puesto Vecino 999',
            passBrand: 'CoolerMaster',
            passModel: 'Base Pad E2E',
            passAgreedCost: 40,
            quantity: 1,
            unitPrice: 80,
          },
        ],
      })
      .expect(201);

    const saleMulti = saleMultiRes.body as SaleResponse;
    createdSaleIds.push(saleMulti.id);
    expect(saleMulti.receiptNumber).toBe('B001-00000001');
    expect(saleMulti.companyId).toBe(companyAId);
    expect(saleMulti.totalAmount).toBe(2680);

    // Verificar que cada QuantityStock descontó de su empresa propietaria REAL y NO de companyAId
    const lapCentralAAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: lapCentralABefore.id },
    });
    const mouseCentralAAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralABefore.id },
    });
    const mouseCentralBAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralBBefore.id },
    });
    const mochilaPuestoAAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mochilaPuestoABefore.id },
    });

    expect(lapCentralAAfter.quantity).toBe(lapCentralABefore.quantity - 1);
    expect(mouseCentralAAfter.quantity).toBe(mouseCentralABefore.quantity); // intacto (12)
    expect(mouseCentralBAfter.quantity).toBe(mouseCentralBBefore.quantity - 3); // 6 - 3 = 3 en Empresa B
    expect(mochilaPuestoAAfter.quantity).toBe(mochilaPuestoABefore.quantity - 1);
    expect(mouseCentralBAfter.lastInboundAt.getTime()).toBe(
      mouseCentralBBefore.lastInboundAt.getTime(),
    );

    // 3. Empresa B emite su propio correlativo B001-00000001 sin colisión
    const saleBRes = await request(app.getHttpServer())
      .post('/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        receiptType: 'BOLETA',
        locationId: puestoLocationId,
        sellerUserId,
        customerDocType: 'SIN_DOC',
        customerName: 'Cliente Empresa B E2E',
        paymentMethod: 'YAPE',
        items: [
          {
            sourceLocationId: puestoLocationId,
            hardwareItemId: lapA5Id,
            quantity: 1,
            unitPrice: 2450,
          },
        ],
      })
      .expect(201);
    const saleB = saleBRes.body as SaleResponse;
    createdSaleIds.push(saleB.id);
    expect(saleB.receiptNumber).toBe('B001-00000001');
    expect(saleB.companyId).toBe(companyBId);

    await assertInventoryIntegrity();
  });

  it('Escenario 6: DEVOLUCION_DINERO parcial (NC 07) y total (NC 06) reingresando regalo sano a su empresa real', async () => {
    const lapA1Id = hwIds.get(serials.lapA1)!;

    const saleMulti = await prisma.sale.findFirstOrThrow({
      where: { companyId: companyAId, receiptNumber: 'B001-00000001' },
      include: { items: true },
    });
    const laptopPaidLine = saleMulti.items.find((i) => i.itemId === lapA1Id)!;
    const mousePaidLine = saleMulti.items.find(
      (i) => i.catalogId === mouseCatalogId && !i.isGift,
    )!;
    const mouseGiftLine = saleMulti.items.find(
      (i) => i.catalogId === mouseCatalogId && i.isGift,
    )!;
    const passPaidLine = saleMulti.items.find((i) => i.isThirdPartyPass)!;

    const mouseCentralABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    const mouseCentralBBefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyBId,
        },
      },
    });

    // 1. Devolución PARCIAL: 1 mouse pagado con falla (EN_GARANTIA) + 1 mouse regalo sano (REINGRESO_STOCK)
    const partialRes = await request(app.getHttpServer())
      .post('/sales/warranties')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'DEVOLUCION_DINERO',
        originalSaleId: saleMulti.id,
        reason: 'Devolución parcial de mouse con falla + regalo sano E2E',
        locationId: centralLocationId,
        items: [
          {
            saleItemId: mousePaidLine.id,
            quantity: 1,
            disposition: 'EN_GARANTIA',
          },
          {
            saleItemId: mouseGiftLine.id,
            quantity: 1,
            disposition: 'REINGRESO_STOCK',
          },
        ],
      })
      .expect(201);

    expect(partialRes.body.refundAmount).toBe(50);
    expect(partialRes.body.creditNoteNumber).toBe('BC01-00000001');
    expect(partialRes.body.creditNoteReasonCode).toBe('DEVOLUCION_POR_ITEM');

    const cnPartialReceipt = await request(app.getHttpServer())
      .get(`/sales/credit-notes/${partialRes.body.creditNoteId as string}/receipt`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(cnPartialReceipt.body.sunatReasonCode).toBe('07');
    expect(cnPartialReceipt.body.items).toHaveLength(1);
    expect(cnPartialReceipt.body.totalAmount).toBe(50);

    const saleAfterPartial = await prisma.sale.findUniqueOrThrow({
      where: { id: saleMulti.id },
    });
    expect(saleAfterPartial.status).toBe('DEVUELTA_PARCIAL');

    // El regalo sano que salió de Empresa B regresa +1 a Empresa B (3 -> 4), y el mouse fallado en EN_GARANTIA NO suma stock vendible
    const mouseCentralAAfterPartial = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralABefore.id },
    });
    const mouseCentralBAfterPartial = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralBBefore.id },
    });
    expect(mouseCentralAAfterPartial.quantity).toBe(mouseCentralABefore.quantity);
    expect(mouseCentralBAfterPartial.quantity).toBe(mouseCentralBBefore.quantity + 1);
    expect(mouseCentralBAfterPartial.lastInboundAt.getTime()).toBe(
      mouseCentralBBefore.lastInboundAt.getTime(),
    );

    await assertInventoryIntegrity();

    // 2. Devolución TOTAL del saldo restante pagado (laptop S/ 2500 + 1 mouse pagado restante S/ 50 + pase S/ 80 = S/ 2630)
    const totalRes = await request(app.getHttpServer())
      .post('/sales/warranties')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'DEVOLUCION_DINERO',
        originalSaleId: saleMulti.id,
        reason: 'Devolución total del saldo restante del comprobante E2E',
        locationId: centralLocationId,
        items: [
          {
            saleItemId: laptopPaidLine.id,
            quantity: 1,
            disposition: 'EN_GARANTIA',
          },
          {
            saleItemId: mousePaidLine.id,
            quantity: 1,
            disposition: 'EN_GARANTIA',
          },
          {
            saleItemId: passPaidLine.id,
            quantity: 1,
            disposition: 'EN_GARANTIA',
          },
        ],
      })
      .expect(201);

    expect(totalRes.body.refundAmount).toBe(2630);
    expect(totalRes.body.creditNoteNumber).toBe('BC01-00000002');
    expect(totalRes.body.creditNoteReasonCode).toBe('DEVOLUCION_TOTAL');

    const cnTotalReceipt = await request(app.getHttpServer())
      .get(`/sales/credit-notes/${totalRes.body.creditNoteId as string}/receipt`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(cnTotalReceipt.body.sunatReasonCode).toBe('06');
    expect(cnTotalReceipt.body.totalAmount).toBe(2630);

    const saleAfterTotal = await prisma.sale.findUniqueOrThrow({
      where: { id: saleMulti.id },
    });
    const lapA1AfterTotal = await prisma.hardwareItem.findUniqueOrThrow({
      where: { id: lapA1Id },
    });
    expect(saleAfterTotal.status).toBe('ANULADA');
    expect(lapA1AfterTotal.status).toBe(ItemStatus.EN_GARANTIA);

    await assertInventoryIntegrity();
  });

  it('Escenario 7: CAMBIO_MISMO_MODELO cruzando empresas (serie y cantidad) sin NC + CAMBIO_OTRO_MODELO con pago MIXTO', async () => {
    const lapA2Id = hwIds.get(serials.lapA2)!; // central, companyA (EN_STOCK)
    const lapB1Id = hwIds.get(serials.lapB1)!; // central, companyB (EN_STOCK)
    const lapA3Id = hwIds.get(serials.lapA3)!; // puesto, companyA (EN_STOCK)
    const lapA5Id = hwIds.get(serials.lapA5)!; // vendido en saleB (companyB)

    // 1. Emitir Boleta en Empresa A con lapA2 (companyA) + 2 mouses (companyA)
    const saleSameRes = await request(app.getHttpServer())
      .post('/sales')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        receiptType: 'BOLETA',
        companyId: companyAId,
        locationId: centralLocationId,
        sellerUserId,
        customerDocType: 'SIN_DOC',
        customerName: 'Cliente Cambio Mismo Modelo E2E',
        paymentMethod: 'EFECTIVO',
        items: [
          {
            sourceLocationId: centralLocationId,
            hardwareItemId: lapA2Id,
            quantity: 1,
            unitPrice: 2500,
          },
          {
            sourceLocationId: centralLocationId,
            catalogId: mouseCatalogId,
            companyId: companyAId,
            quantity: 2,
            unitPrice: 45,
          },
        ],
      })
      .expect(201);
    const saleSame = saleSameRes.body as SaleResponse;
    createdSaleIds.push(saleSame.id);
    const sameLapLine = saleSame.items.find((i) => i.itemId === lapA2Id)!;
    const sameMouseLine = saleSame.items.find((i) => i.catalogId === mouseCatalogId)!;

    const lapCentralBBefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: centralLocationId,
          companyId: companyBId,
        },
      },
    });
    const mouseCentralABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });
    const mouseCentralBBefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyBId,
        },
      },
    });

    // Ejecutar CAMBIO_MISMO_MODELO entregando reemplazos de Empresa B (empresa diferente a la boleta original de Empresa A)
    const wSameRes = await request(app.getHttpServer())
      .post('/sales/warranties')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'CAMBIO_MISMO_MODELO',
        originalSaleId: saleSame.id,
        reason: 'Canje mismo modelo entregando unidades de Empresa B E2E',
        locationId: centralLocationId,
        items: [
          {
            saleItemId: sameLapLine.id,
            quantity: 1,
            disposition: 'EN_GARANTIA',
            replacementHardwareItemId: lapB1Id,
          },
          {
            saleItemId: sameMouseLine.id,
            quantity: 2,
            disposition: 'EN_GARANTIA',
            replacementLocationId: centralLocationId,
            replacementCompanyId: companyBId,
          },
        ],
      })
      .expect(201);

    expect(wSameRes.body.creditNoteId).toBeNull();
    expect(wSameRes.body.replacementSaleId).toBeNull();
    expect(wSameRes.body.refundAmount).toBe(0);
    expect(wSameRes.body.extraChargedAmount).toBe(0);

    const saleSameAfter = await prisma.sale.findUniqueOrThrow({
      where: { id: saleSame.id },
    });
    const lapA2After = await prisma.hardwareItem.findUniqueOrThrow({
      where: { id: lapA2Id },
    });
    const lapB1After = await prisma.hardwareItem.findUniqueOrThrow({
      where: { id: lapB1Id },
    });
    const lapCentralBAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: lapCentralBBefore.id },
    });
    const mouseCentralAAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralABefore.id },
    });
    const mouseCentralBAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralBBefore.id },
    });

    expect(saleSameAfter.status).toBe('EMITIDA'); // boleta original intacta sin NC
    expect(lapA2After.status).toBe(ItemStatus.EN_GARANTIA);
    expect(lapB1After.status).toBe(ItemStatus.VENDIDO);
    expect(lapCentralBAfter.quantity).toBe(lapCentralBBefore.quantity - 1); // -1 en Empresa B
    expect(mouseCentralAAfter.quantity).toBe(mouseCentralABefore.quantity); // Empresa A intacta
    expect(mouseCentralBAfter.quantity).toBe(mouseCentralBBefore.quantity - 2); // -2 en Empresa B

    await assertInventoryIntegrity();

    // 2. Ejecutar CAMBIO_OTRO_MODELO con pago MIXTO sobre saleB (B001-00000001 de Empresa B, S/ 2450)
    const saleB = await prisma.sale.findFirstOrThrow({
      where: { companyId: companyBId, receiptNumber: 'B001-00000001' },
      include: { items: true },
    });
    const saleBLapLine = saleB.items.find((i) => i.itemId === lapA5Id)!;

    const lapPuestoABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: puestoLocationId,
          companyId: companyAId,
        },
      },
    });

    const wOtherRes = await request(app.getHttpServer())
      .post('/sales/warranties')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        type: 'CAMBIO_OTRO_MODELO',
        originalSaleId: saleB.id,
        reason: 'Cambio por otro equipo con pago MIXTO E2E',
        locationId: puestoLocationId,
        items: [
          {
            saleItemId: saleBLapLine.id,
            quantity: 1,
            disposition: 'EN_GARANTIA',
          },
        ],
        replacementSale: {
          receiptType: 'BOLETA',
          companyId: companyAId,
          locationId: puestoLocationId,
          sellerUserId,
          customerDocType: 'SIN_DOC',
          customerName: 'Cliente Cambio Pago Mixto E2E',
          paymentMethod: 'MIXTO',
          paymentBreakdown: [
            { method: 'YAPE', amount: 1600 },
            { method: 'EFECTIVO', amount: 1100 },
          ],
          items: [
            {
              sourceLocationId: puestoLocationId,
              hardwareItemId: lapA3Id,
              quantity: 1,
              unitPrice: 2700,
            },
          ],
        },
      })
      .expect(201);

    const replacementSale = wOtherRes.body.replacementSale as SaleResponse;
    expect(replacementSale).toBeDefined();
    createdSaleIds.push(replacementSale.id);
    expect(wOtherRes.body.creditNoteReasonCode).toBe('DEVOLUCION_TOTAL');
    expect(wOtherRes.body.extraChargedAmount).toBe(250);
    expect(wOtherRes.body.refundAmount).toBe(0);

    const saleBAfter = await prisma.sale.findUniqueOrThrow({ where: { id: saleB.id } });
    const lapA5After = await prisma.hardwareItem.findUniqueOrThrow({ where: { id: lapA5Id } });
    const lapA3After = await prisma.hardwareItem.findUniqueOrThrow({ where: { id: lapA3Id } });
    const lapPuestoAAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: lapPuestoABefore.id },
    });

    expect(saleBAfter.status).toBe('ANULADA');
    expect(lapA5After.status).toBe(ItemStatus.EN_GARANTIA);
    expect(lapA3After.status).toBe(ItemStatus.VENDIDO);
    expect(lapPuestoAAfter.quantity).toBe(lapPuestoABefore.quantity - 1);

    await assertInventoryIntegrity();
  });

  it('Escenario 8: Resolución de productos en garantía (serializado, por cantidad e ingreso directo sin venta) en REINGRESO_STOCK y DE_BAJA', async () => {
    const lapA1Id = hwIds.get(serials.lapA1)!; // EN_GARANTIA (companyA)
    const lapA5Id = hwIds.get(serials.lapA5)!; // EN_GARANTIA (companyB)
    const mocA2Id = hwIds.get(serials.mocA2)!; // EN_STOCK en central (companyA)
    const mocA3Id = hwIds.get(serials.mocA3)!; // EN_STOCK en central (companyA)

    const pendingItemsInDb = await prisma.warrantyReturnItem.findMany({
      where: {
        resolutionStatus: 'PENDIENTE',
        catalogId: { in: createdCatalogIds },
      },
      orderBy: { createdAt: 'asc' },
    });

    const pendingLapA1 = pendingItemsInDb.find((i) => i.hardwareItemId === lapA1Id)!;
    const pendingLapA5 = pendingItemsInDb.find((i) => i.hardwareItemId === lapA5Id)!;
    const pendingMouseItemsB = pendingItemsInDb.filter(
      (i) => i.catalogId === mouseCatalogId && i.companyId === companyBId,
    );
    expect(pendingLapA1).toBeDefined();
    expect(pendingLapA5).toBeDefined();
    expect(pendingMouseItemsB.length).toBeGreaterThanOrEqual(2);

    // 1. Serializado por garantía: REINGRESO_STOCK (lapA1 -> puestoLocationId, companyA) y DE_BAJA (lapA5 -> companyB)
    const lapPuestoABefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: laptopCatalogId,
          locationId: puestoLocationId,
          companyId: companyAId,
        },
      },
    });

    await request(app.getHttpServer())
      .patch(`/sales/warranties/pending-items/${pendingLapA1.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolution: 'REINGRESO_STOCK',
        locationId: puestoLocationId,
        notes: 'Laptop reparada y reingresada a puesto E2E',
      })
      .expect(200);

    const lapPuestoAAfter = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: lapPuestoABefore.id },
    });
    expect(lapPuestoAAfter.quantity).toBe(lapPuestoABefore.quantity + 1);
    expect(lapPuestoAAfter.lastInboundAt.getTime()).toBe(
      lapPuestoABefore.lastInboundAt.getTime(),
    );
    expect(Number(lapPuestoAAfter.purchasePrice)).toBe(
      Number(lapPuestoABefore.purchasePrice),
    );

    const lapDecommRes = await request(app.getHttpServer())
      .patch(`/sales/warranties/pending-items/${pendingLapA5.id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolution: 'DE_BAJA',
        notes: 'Placa irrecuperable E2E',
      })
      .expect(200);
    expect(lapDecommRes.body.hardwareStatus).toBe('DE_BAJA');

    // 2. Por cantidad por garantía: REINGRESO_STOCK vuelve a su empresa real (companyBId) sin tocar lastInboundAt ni purchasePrice; DE_BAJA no suma stock
    const mouseCentralBBefore = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mouseCatalogId,
          locationId: centralLocationId,
          companyId: companyBId,
        },
      },
    });

    await request(app.getHttpServer())
      .patch(`/sales/warranties/pending-items/${pendingMouseItemsB[0].id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolution: 'REINGRESO_STOCK',
        locationId: centralLocationId,
        notes: 'Mouse cambiado por proveedor y reingresado E2E',
      })
      .expect(200);

    const mouseCentralBAfterRestock = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralBBefore.id },
    });
    expect(mouseCentralBAfterRestock.quantity).toBe(
      mouseCentralBBefore.quantity + pendingMouseItemsB[0].quantity,
    );
    expect(mouseCentralBAfterRestock.lastInboundAt.getTime()).toBe(
      mouseCentralBBefore.lastInboundAt.getTime(),
    );
    expect(Number(mouseCentralBAfterRestock.purchasePrice)).toBe(
      Number(mouseCentralBBefore.purchasePrice),
    );

    await request(app.getHttpServer())
      .patch(`/sales/warranties/pending-items/${pendingMouseItemsB[1].id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolution: 'DE_BAJA',
        notes: 'Mouse descartado por daño físico E2E',
      })
      .expect(200);

    const mouseCentralBAfterDecomm = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mouseCentralBBefore.id },
    });
    expect(mouseCentralBAfterDecomm.quantity).toBe(mouseCentralBAfterRestock.quantity);

    // 3. Ingreso directo sin venta (DIRECT_INVENTORY) en ambos caminos: REINGRESO_STOCK (mocA3) y DE_BAJA (mocA2)
    const mocCentralBeforeManual = await prisma.quantityStock.findUniqueOrThrow({
      where: {
        catalogId_locationId_companyId: {
          catalogId: mochilaCatalogId,
          locationId: centralLocationId,
          companyId: companyAId,
        },
      },
    });

    await request(app.getHttpServer())
      .patch(`/hardware-items/${mocA3Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'EN_GARANTIA' })
      .expect(200);

    const pendingQueueRes = await request(app.getHttpServer())
      .get('/sales/warranties/pending-items')
      .query({ search: serials.mocA3 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const directRow = (
      pendingQueueRes.body.items as Array<{
        source: string;
        warrantyReturnItemId: string | null;
        warrantyCode: string | null;
        hardwareItemId: string | null;
      }>
    ).find((row) => row.hardwareItemId === mocA3Id);
    expect(directRow).toBeDefined();
    expect(directRow!.source).toBe('DIRECT_INVENTORY');

    await request(app.getHttpServer())
      .patch(`/sales/warranties/direct-items/${mocA3Id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolution: 'REINGRESO_STOCK',
        locationId: centralLocationId,
        notes: 'Unidad directa revisada y reingresada a stock E2E',
      })
      .expect(200);

    const mocCentralAfterDirectRestock = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mocCentralBeforeManual.id },
    });
    expect(mocCentralAfterDirectRestock.quantity).toBe(mocCentralBeforeManual.quantity);
    expect(mocCentralAfterDirectRestock.lastInboundAt.getTime()).toBe(
      mocCentralBeforeManual.lastInboundAt.getTime(),
    );
    expect(Number(mocCentralAfterDirectRestock.purchasePrice)).toBe(
      Number(mocCentralBeforeManual.purchasePrice),
    );

    // Segundo equipo directo (mocA2) -> DE_BAJA sin sumar stock
    await request(app.getHttpServer())
      .patch(`/hardware-items/${mocA2Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'EN_GARANTIA' })
      .expect(200);

    const directDecommRes = await request(app.getHttpServer())
      .patch(`/sales/warranties/direct-items/${mocA2Id}/resolve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        resolution: 'DE_BAJA',
        notes: 'Unidad directa dada de baja E2E',
      })
      .expect(200);
    expect(directDecommRes.body.hardwareStatus).toBe('DE_BAJA');

    const mocCentralAfterDirectDecomm = await prisma.quantityStock.findUniqueOrThrow({
      where: { id: mocCentralBeforeManual.id },
    });
    expect(mocCentralAfterDirectDecomm.quantity).toBe(
      mocCentralBeforeManual.quantity - 1,
    );

    await assertInventoryIntegrity();
  });

  it('Escenario 9: Desactivar producto con stock lo envía al final en GET /catalog conservando totalStock y reactivarlo lo preserva', async () => {
    // Desactivar mochilaCatalogId (conserva 1 unidad en central: mocA3)
    await request(app.getHttpServer())
      .patch(`/catalog/${mochilaCatalogId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: false })
      .expect(200);

    const listWhileInactive = await request(app.getHttpServer())
      .get('/catalog')
      .query({ search: prefix, limit: 100 })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const itemsInactive = listWhileInactive.body.items as CatalogListItemDto[];
    expect(itemsInactive).toHaveLength(3);
    const lastItem = itemsInactive[itemsInactive.length - 1];
    expect(lastItem.id).toBe(mochilaCatalogId);
    expect(lastItem.active).toBe(false);
    expect(lastItem.totalStock).toBe(1);

    await assertInventoryIntegrity();

    // Reactivar mochilaCatalogId y confirmar que mantiene exactamente su stock
    await request(app.getHttpServer())
      .patch(`/catalog/${mochilaCatalogId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: true })
      .expect(200);

    const detailReactivated = await request(app.getHttpServer())
      .get(`/catalog/${mochilaCatalogId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(detailReactivated.body.item.active).toBe(true);
    expect(detailReactivated.body.totalStockOverall).toBe(1);

    await assertInventoryIntegrity();
  });
});
