import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { numberToSpanishWords } from '../../domain/services/amount-in-words.util';
import {
  FREE_TRANSFER_LEGEND,
  buildSimulatedConsultationUrl,
  buildSunatQrPayload,
  resolveReceiptTitle,
} from '../../domain/services/sunat-payload.util';
import type { ReceiptResponseDto } from '../dto/receipt-response.dto';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class GetSaleReceiptUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
  ) {}

  async execute(
    idOrReceipt: string,
    user: { id: string; role: string; locationId: string | null },
    companyId?: string,
  ): Promise<ReceiptResponseDto> {
    const isUuid = UUID_V4_REGEX.test(idOrReceipt.trim());
    const sale = isUuid
      ? await this.saleRepository.findById(idOrReceipt.trim())
      : await this.saleRepository.findByReceiptNumber(
          idOrReceipt.trim().toUpperCase(),
          companyId,
        );

    if (!sale) {
      throw new NotFoundException(`Comprobante "${idOrReceipt}" no encontrado`);
    }

    if (
      (user.role === 'VENDEDOR' || user.role === 'TECNICO') &&
      sale.locationId !== user.locationId
    ) {
      throw new ForbiddenException(
        'No tienes permiso para imprimir comprobantes de otro puesto',
      );
    }

    const companyRuc = sale.companyRuc ?? '';
    const qrPayload = buildSunatQrPayload({
      companyRuc,
      receiptType: sale.receiptType,
      series: sale.series,
      correlative: sale.correlative,
      igvAmount: sale.igvAmount,
      totalAmount: sale.totalAmount,
      issuedAt: sale.createdAt,
      customerDocType: sale.customerDocType,
      customerDocNumber: sale.customerDocNumber,
      sunatHash: sale.sunatHash,
    });

    const fallbackBreakdown = sale.isFreeTransfer
      ? []
      : sale.paymentBreakdown && sale.paymentBreakdown.length > 0
        ? sale.paymentBreakdown
        : sale.paymentMethod !== 'MIXTO'
          ? [{ method: sale.paymentMethod, amount: sale.totalAmount }]
          : [];

    let referenceReceiptNumber = sale.referenceReceiptNumber ?? null;
    if (sale.referenceSaleId && !referenceReceiptNumber) {
      const refSale = await this.saleRepository.findById(sale.referenceSaleId);
      referenceReceiptNumber = refSale?.receiptNumber ?? null;
    }

    return {
      saleId: sale.id,
      company: {
        id: sale.companyId,
        name: sale.companyName ?? '',
        ruc: companyRuc,
        address: sale.companyAddress ?? '',
        phone: sale.companyPhone ?? null,
        receiptTerms: sale.companyReceiptTerms ?? null,
      },
      receiptType: sale.receiptType,
      receiptTitle: resolveReceiptTitle(sale.receiptType, sale.isFreeTransfer),
      receiptNumber: sale.receiptNumber,
      status: sale.status,
      issuedAt: sale.createdAt,
      customer: {
        docType: sale.customerDocType,
        docNumber: sale.customerDocNumber,
        name: sale.customerName,
        address: sale.customerAddress,
      },
      paymentCondition: sale.isFreeTransfer ? 'GRATUITO' : sale.paymentCondition,
      sellerName: sale.sellerName ?? '',
      observation: sale.observation,
      isFreeTransfer: sale.isFreeTransfer,
      freeTransferLegend: sale.isFreeTransfer
        ? sale.freeTransferLegend || FREE_TRANSFER_LEGEND
        : null,
      referenceSaleId: sale.referenceSaleId,
      referenceReceiptNumber,
      // El comprobante impreso nunca expone campos ni marcas de pases de terceros
      items: sale.items.map((item) => ({
        description: item.descriptionSnapshot,
        serialNumber: item.serialNumberSnapshot,
        quantity: item.quantity,
        unitMeasure: item.unitMeasure,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        isGift: item.isGift,
        referenceUnitValue: item.referenceUnitValue,
      })),
      taxableAmount: sale.taxableAmount,
      igvAmount: sale.igvAmount,
      totalAmount: sale.totalAmount,
      paymentBreakdown: fallbackBreakdown,
      amountInWords: numberToSpanishWords(sale.totalAmount),
      qrPayload,
      consultationUrl: buildSimulatedConsultationUrl(companyRuc, sale.receiptNumber),
      termsAndConditions: sale.companyReceiptTerms ?? null,
    };
  }
}
