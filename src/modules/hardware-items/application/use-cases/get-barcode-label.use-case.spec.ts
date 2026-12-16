import { jest } from '@jest/globals';
import { GetBarcodeLabelUseCase } from './get-barcode-label.use-case';
import { GetBatchBarcodeLabelsUseCase } from './get-batch-barcode-labels.use-case';
import { HardwareItemEntity } from '../../domain/entities/hardware-item.entity';
import { CatalogItemEntity } from '../../../catalog/domain/entities/catalog-item.entity';
import { LocationEntity } from '../../../locations/domain/entities/location.entity';

describe('Barcode Label Use Cases (Individual & Batch)', () => {
  const createdAt = new Date('2026-11-10T14:30:00.000Z');
  const hwItem = new HardwareItemEntity(
    'hw-1',
    'SN-ACER-001',
    'cat-1',
    'loc-1',
    'comp-1',
    'EN_STOCK',
    'Plata',
    null,
    1800,
    createdAt,
    new Date('2026-11-20T09:00:00.000Z'),
    [],
    null,
    'Mundo Portátil S.A.C.',
    '20601234567',
  );
  const catalogItem = new CatalogItemEntity(
    'cat-1',
    'NB-ACER-001',
    'Acer',
    'A515-56',
    'cat-laptop',
    'i5-1135G7',
    '16GB DDR4',
    '512GB SSD',
    'Iris Xe',
    '15.6"',
    true,
    2,
    false,
    true,
    new Date('2026-11-01T00:00:00.000Z'),
    '  Teclado español retroiluminado  ',
  );
  const location = new LocationEntity('loc-1', 'Almacén Central', 'ALMACEN_CENTRAL', true, new Date());

  let mockHardwareRepo: any;
  let mockCatalogRepo: any;
  let mockLocationRepo: any;
  let mockAuditLogPort: any;

  beforeEach(() => {
    mockHardwareRepo = {
      findById: jest.fn().mockImplementation(async (id: string) => (id === 'hw-1' ? hwItem : null)),
    };
    mockCatalogRepo = {
      findById: jest.fn().mockResolvedValue(catalogItem),
    };
    mockLocationRepo = {
      findById: jest.fn().mockResolvedValue(location),
    };
    mockAuditLogPort = {
      record: jest.fn().mockImplementation(async () => {}),
    };
  });

  it('GetBarcodeLabelUseCase debe incluir entryDate (createdAt), color, companyName y companyRuc', async () => {
    const useCase = new GetBarcodeLabelUseCase(
      mockHardwareRepo,
      mockCatalogRepo,
      mockLocationRepo,
      mockAuditLogPort,
    );

    const label = await useCase.execute('hw-1', 'user-1', '127.0.0.1');

    expect(label).toEqual({
      hardwareItemId: 'hw-1',
      barcodeValue: 'SN-ACER-001',
      title: 'Acer A515-56',
      specsSummary: 'i5-1135G7 | 16GB DDR4 | 512GB SSD | Iris Xe | 15.6"',
      description: 'Teclado español retroiluminado',
      locationName: 'Almacén Central',
      purchasePrice: 1800,
      entryDate: createdAt,
      color: 'Plata',
      companyName: 'Mundo Portátil S.A.C.',
      companyRuc: '20601234567',
    });
  });

  it('GetBatchBarcodeLabelsUseCase debe incluir description, entryDate, color, companyName y companyRuc para cada ítem', async () => {
    const useCase = new GetBatchBarcodeLabelsUseCase(
      mockHardwareRepo,
      mockCatalogRepo,
      mockLocationRepo,
      mockAuditLogPort,
    );

    const labels = await useCase.execute(['hw-1'], 'user-1', '127.0.0.1');

    expect(labels).toHaveLength(1);
    expect(labels[0]).toEqual(
      expect.objectContaining({
        hardwareItemId: 'hw-1',
        description: 'Teclado español retroiluminado',
        entryDate: createdAt,
        color: 'Plata',
        companyName: 'Mundo Portátil S.A.C.',
        companyRuc: '20601234567',
      }),
    );
  });
});
