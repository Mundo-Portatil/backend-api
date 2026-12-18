import { jest } from '@jest/globals';
import { CreditNoteEntity } from '../../domain/entities/credit-note.entity';
import { SaleEntity } from '../../domain/entities/sale.entity';
import { SaleItemEntity } from '../../domain/entities/sale-item.entity';
import { WarrantyReturnEntity } from '../../domain/entities/warranty-return.entity';
import { WarrantyReturnItemEntity } from '../../domain/entities/warranty-return-item.entity';
import { GetCreditNoteReceiptUseCase } from './get-credit-note-receipt.use-case';

describe('CreditNoteEntity & GetCreditNoteReceiptUseCase', () => {
  it('resuelve series BC01/FC01, códigos SUNAT 06/07 y desglose IGV 18%', () => {
    const cnBoleta = CreditNoteEntity.create({
      originalReceiptType: 'BOLETA',
      correlative: 5,
      companyId: 'comp-a',
      originalSaleId: 'sale-1',
      reasonCode: 'DEVOLUCION_TOTAL',
      reasonDescription: 'Devolución total de laptop',
      totalAmount: 1180,
      issuedByUserId: 'admin-1',
    });

    expect(cnBoleta.series).toBe('BC01');
    expect(cnBoleta.creditNoteNumber).toBe('BC01-00000005');
    expect(CreditNoteEntity.resolveSunatReasonCode(cnBoleta.reasonCode)).toBe('06');
    expect(cnBoleta.taxableAmount).toBe(1000);
    expect(cnBoleta.igvAmount).toBe(180);
    expect(cnBoleta.totalAmount).toBe(1180);

    const cnFactura = CreditNoteEntity.create({
      originalReceiptType: 'FACTURA',
      correlative: 1,
      companyId: 'comp-a',
      originalSaleId: 'sale-2',
      reasonCode: 'DEVOLUCION_POR_ITEM',
      reasonDescription: 'Devolución parcial',
      totalAmount: 236,
      issuedByUserId: 'admin-1',
    });

    expect(cnFactura.series).toBe('FC01');
    expect(cnFactura.creditNoteNumber).toBe('FC01-00000001');
    expect(CreditNoteEntity.resolveSunatReasonCode(cnFactura.reasonCode)).toBe('07');

    expect(() =>
      CreditNoteEntity.create({
        originalReceiptType: 'NOTA_VENTA',
        correlative: 1,
        companyId: 'comp-a',
        originalSaleId: 'sale-3',
        reasonCode: 'DEVOLUCION_TOTAL',
        reasonDescription: 'No aplica',
        totalAmount: 100,
        issuedByUserId: 'admin-1',
      }),
    ).toThrow(/Nota de Venta/);
  });

  it('Ajuste #5: GetCreditNoteReceiptUseCase incluye únicamente ítems pagados (!isGift) que suman exactamente creditNote.totalAmount', async () => {
    const cn = CreditNoteEntity.create({
      originalReceiptType: 'BOLETA',
      correlative: 1,
      companyId: 'comp-a',
      originalSaleId: 'sale-1',
      reasonCode: 'DEVOLUCION_TOTAL',
      reasonDescription: 'Falla de pantalla',
      totalAmount: 2500,
      sunatHash: 'SIM-HASH',
      issuedByUserId: 'admin-1',
    });

    const sale = new SaleEntity(
      'sale-1',
      'BOLETA',
      'B001',
      1,
      'B001-00000001',
      'comp-a',
      'loc-central',
      'seller-1',
      'admin-1',
      'DNI',
      '71234567',
      'Juan Pérez',
      'Tacna',
      'CONTADO',
      null,
      2118.64,
      381.36,
      2500,
      'EFECTIVO',
      [{ method: 'EFECTIVO', amount: 2500 }],
      'ANULADA',
      'PENDIENTE_ENVIO',
      'HASH-1',
      null,
      'Garantía',
      new Date(),
      'admin-1',
      new Date(),
      new Date(),
      [
        SaleItemEntity.createOwn({
          sourceLocationId: 'loc-central',
          itemId: 'hw-1',
          catalogId: 'cat-1',
          descriptionSnapshot: 'Laptop Asus',
          serialNumberSnapshot: 'SN-1',
          unitPrice: 2500,
          isGift: false,
        }),
        SaleItemEntity.createOwn({
          sourceLocationId: 'loc-central',
          catalogId: 'cat-2',
          descriptionSnapshot: 'Mouse de Regalo',
          unitPrice: 0,
          isGift: true,
        }),
      ],
      'Mundo Portátil S.A.C.',
      '20601234567',
      'Av. Bolognesi 123',
    );

    const warranty = new WarrantyReturnEntity(
      'war-1',
      'GAR-998877',
      'DEVOLUCION_DINERO',
      'sale-1',
      null,
      null,
      'cn-1',
      null,
      'Falla de pantalla',
      2500,
      0,
      'admin-1',
      'loc-central',
      new Date(),
      [
        WarrantyReturnItemEntity.create({
          saleItemId: 'si-1',
          hardwareItemId: 'hw-1',
          catalogId: 'cat-1',
          companyId: 'comp-a',
          descriptionSnapshot: 'Laptop Asus',
          serialNumberSnapshot: 'SN-1',
          quantity: 1,
          unitPriceSnapshot: 2500,
          isGift: false,
          isThirdPartyPass: false,
          disposition: 'EN_GARANTIA',
        }),
        WarrantyReturnItemEntity.create({
          saleItemId: 'si-2',
          catalogId: 'cat-2',
          companyId: 'comp-a',
          descriptionSnapshot: 'Mouse de Regalo',
          quantity: 1,
          unitPriceSnapshot: 0,
          isGift: true,
          isThirdPartyPass: false,
          disposition: 'REINGRESO_STOCK',
        }),
      ],
    );

    const useCase = new GetCreditNoteReceiptUseCase(
      { findById: jest.fn<any>().mockResolvedValue(cn) } as any,
      { findById: jest.fn<any>().mockResolvedValue(sale) } as any,
      { findByCreditNoteId: jest.fn<any>().mockResolvedValue(warranty) } as any,
    );

    const receipt = await useCase.execute('cn-1', {
      id: 'admin-1',
      role: 'ADMIN',
      locationId: null,
    });

    expect(receipt.sunatReasonCode).toBe('06');
    expect(receipt.items).toHaveLength(1);
    expect(receipt.items[0].description).toBe('Laptop Asus');
    const printedLinesSum = receipt.items.reduce((acc, it) => acc + it.subtotal, 0);
    expect(printedLinesSum).toBe(receipt.totalAmount);
  });
});
