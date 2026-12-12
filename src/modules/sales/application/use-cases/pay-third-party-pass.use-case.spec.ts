import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { PayThirdPartyPassUseCase } from './pay-third-party-pass.use-case';
import { SaleItemEntity } from '../../domain/entities/sale-item.entity';

describe('PayThirdPartyPassUseCase', () => {
  let useCase: PayThirdPartyPassUseCase;
  let mockSaleRepo: any;
  let mockAuditLog: any;

  beforeEach(() => {
    mockSaleRepo = {
      findSaleItemById: jest.fn<any>(),
      markThirdPartyPassPaid: jest.fn<any>().mockImplementation(async (item: any) => item),
    };
    mockAuditLog = {
      record: jest.fn<any>().mockResolvedValue(undefined),
    };
    useCase = new PayThirdPartyPassUseCase(mockSaleRepo, mockAuditLog);
  });

  it('marca el pase como pagado y registra evento en bitácora', async () => {
    const passItem = new SaleItemEntity(
      'si-1',
      'sale-1',
      null,
      null,
      null,
      null,
      'Lenovo IdeaPad 3',
      'SN-123',
      'UND',
      1,
      2000,
      2000,
      false,
      true,
      'Puesto 115',
      'Lenovo',
      'IdeaPad 3',
      1750,
      false,
      null,
      null,
    );

    mockSaleRepo.findSaleItemById.mockResolvedValue({
      saleItem: passItem,
      saleId: 'sale-1',
      receiptNumber: 'B001-00000001',
      saleStatus: 'EMITIDA',
      saleDate: new Date(),
      companyId: 'comp-a',
      companyName: 'Mundo Portátil S.A.C.',
      locationId: 'loc-1',
      locationName: 'Puesto 102',
      sellerUserId: 'u-1',
      sellerName: 'Carlos',
    });

    const result = await useCase.execute(
      'si-1',
      { passAgreedCost: 1700, passPaidNotes: 'Yape enviado' },
      'admin-1',
    );

    expect(result.passPaid).toBe(true);
    expect(result.passAgreedCost).toBe(1700);
    expect(result.passPaidNotes).toBe('Yape enviado');
    expect(mockAuditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'THIRD_PARTY_PASS_PAID' }),
    );
  });

  it('rechaza si no existe, no es pase, venta anulada o ya pagado', async () => {
    mockSaleRepo.findSaleItemById.mockResolvedValueOnce(null);
    await expect(useCase.execute('missing', {})).rejects.toThrow(NotFoundException);

    const ownItem = SaleItemEntity.createOwn({
      sourceLocationId: 'loc-1',
      catalogId: 'cat-1',
      descriptionSnapshot: 'Mouse',
      unitPrice: 20,
    });
    mockSaleRepo.findSaleItemById.mockResolvedValueOnce({
      saleItem: ownItem,
      saleStatus: 'EMITIDA',
    });
    await expect(useCase.execute('si-own', {})).rejects.toThrow(BadRequestException);

    const paidPass = SaleItemEntity.createThirdPartyPass({
      passOriginStore: 'Puesto 115',
      passBrand: 'HP',
      passModel: 'Victus',
      unitPrice: 2500,
    }).markPassPaid('Pagado');

    mockSaleRepo.findSaleItemById.mockResolvedValueOnce({
      saleItem: paidPass,
      saleStatus: 'EMITIDA',
      receiptNumber: 'B001-00000001',
    });
    await expect(useCase.execute('si-paid', {})).rejects.toThrow(ConflictException);
  });
});
