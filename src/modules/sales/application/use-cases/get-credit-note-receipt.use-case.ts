import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CREDIT_NOTE_REPOSITORY } from '../../domain/ports/out/credit-note-repository.port';
import type { CreditNoteRepositoryPort } from '../../domain/ports/out/credit-note-repository.port';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import { numberToSpanishWords } from '../../domain/services/amount-in-words.util';
import {
  buildCreditNoteQrPayload,
  buildSimulatedConsultationUrl,
  resolveCreditNoteReasonLabel,
} from '../../domain/services/sunat-payload.util';
import type { CreditNoteReceiptResponseDto } from '../dto/credit-note-response.dto';

@Injectable()
export class GetCreditNoteReceiptUseCase {
  constructor(
    @Inject(CREDIT_NOTE_REPOSITORY)
    private readonly creditNoteRepository: CreditNoteRepositoryPort,
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
  ) {}

  async execute(
    creditNoteId: string,
    user: { id: string; role: string; locationId: string | null },
  ): Promise<CreditNoteReceiptResponseDto> {
    const creditNote = await this.creditNoteRepository.findById(creditNoteId);
    if (!creditNote) {
      throw new NotFoundException(
        `Nota de Crédito con ID "${creditNoteId}" no encontrada`,
      );
    }

    const [originalSale, warranty] = await Promise.all([
      this.saleRepository.findById(creditNote.originalSaleId),
      this.warrantyRepository.findByCreditNoteId(creditNote.id),
    ]);

    if (!originalSale) {
      throw new NotFoundException(
        `Comprobante modificado por la Nota de Crédito ${creditNote.creditNoteNumber} no encontrado`,
      );
    }

    if (
      (user.role === 'VENDEDOR' || user.role === 'TECNICO') &&
      originalSale.locationId !== user.locationId
    ) {
      throw new ForbiddenException(
        'No tienes permiso para imprimir Notas de Crédito de otro puesto',
      );
    }

    // Ajuste obligatorio #5: incluir únicamente los ítems pagados devueltos (!isGift)
    // de modo que la suma de subtotales coincida exactamente con creditNote.totalAmount
    const paidReturnedItems = warranty
      ? warranty.items
          .filter((item) => !item.isGift && item.unitPriceSnapshot > 0)
          .map((item) => ({
            description: item.descriptionSnapshot,
            serialNumber: item.serialNumberSnapshot,
            quantity: item.quantity,
            unitMeasure: 'UND',
            unitPrice: item.unitPriceSnapshot,
            subtotal: Number((item.quantity * item.unitPriceSnapshot).toFixed(2)),
          }))
      : originalSale.items
          .filter((item) => !item.isGift && item.unitPrice > 0)
          .map((item) => ({
            description: item.descriptionSnapshot,
            serialNumber: item.serialNumberSnapshot,
            quantity: item.quantity,
            unitMeasure: item.unitMeasure,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal,
          }));

    const companyRuc = creditNote.companyRuc ?? originalSale.companyRuc ?? '';
    const { sunatCode, label } = resolveCreditNoteReasonLabel(creditNote.reasonCode);

    const qrPayload = buildCreditNoteQrPayload({
      companyRuc,
      series: creditNote.series,
      correlative: creditNote.correlative,
      igvAmount: creditNote.igvAmount,
      totalAmount: creditNote.totalAmount,
      issuedAt: creditNote.createdAt,
      customerDocType: originalSale.customerDocType,
      customerDocNumber: originalSale.customerDocNumber,
      sunatHash: creditNote.sunatHash,
    });

    return {
      creditNoteId: creditNote.id,
      company: {
        id: creditNote.companyId,
        name: creditNote.companyName ?? originalSale.companyName ?? '',
        ruc: companyRuc,
        address: creditNote.companyAddress ?? originalSale.companyAddress ?? '',
        phone: creditNote.companyPhone ?? originalSale.companyPhone ?? null,
        receiptTerms:
          creditNote.companyReceiptTerms ?? originalSale.companyReceiptTerms ?? null,
      },
      documentTitle: 'NOTA DE CRÉDITO ELECTRÓNICA',
      series: creditNote.series,
      correlative: creditNote.correlative,
      creditNoteNumber: creditNote.creditNoteNumber,
      reasonCode: creditNote.reasonCode,
      sunatReasonCode: sunatCode,
      reasonLabel: label,
      reasonDescription: creditNote.reasonDescription,
      issuedAt: creditNote.createdAt,
      issuedByName: creditNote.issuedByName ?? '',
      warrantyCode: warranty?.code ?? creditNote.warrantyCode ?? null,
      originalSale: {
        id: originalSale.id,
        receiptType: originalSale.receiptType,
        receiptNumber: originalSale.receiptNumber,
        issuedAt: originalSale.createdAt,
      },
      customer: {
        docType: originalSale.customerDocType,
        docNumber: originalSale.customerDocNumber,
        name: originalSale.customerName,
        address: originalSale.customerAddress,
      },
      items: paidReturnedItems,
      taxableAmount: creditNote.taxableAmount,
      igvAmount: creditNote.igvAmount,
      totalAmount: creditNote.totalAmount,
      amountInWords: numberToSpanishWords(creditNote.totalAmount),
      qrPayload,
      consultationUrl: buildSimulatedConsultationUrl(
        companyRuc,
        creditNote.creditNoteNumber,
      ),
    };
  }
}
