import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { WarrantyTypeValue } from '../../domain/entities/warranty-return.entity';
import type { WarrantyItemDispositionValue } from '../../domain/entities/warranty-return-item.entity';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import type {
  WarrantyActDeliveredItemDto,
  WarrantyActResponseDto,
} from '../dto/warranty-act-response.dto';

function resolveWarrantyTypeLabel(type: WarrantyTypeValue): string {
  switch (type) {
    case 'DEVOLUCION_DINERO':
      return 'Devolución de dinero';
    case 'CAMBIO_MISMO_MODELO':
      return 'Cambio por el mismo modelo';
    case 'CAMBIO_OTRO_MODELO':
      return 'Cambio por otro modelo';
    default:
      return 'Cambio por otro modelo';
  }
}

function resolveDispositionLabel(disposition: WarrantyItemDispositionValue): string {
  return disposition === 'EN_GARANTIA'
    ? 'Ingresa a garantía (con falla)'
    : 'Regresa a stock normal (sano)';
}

@Injectable()
export class GetWarrantyActUseCase {
  constructor(
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
  ) {}

  async execute(
    warrantyId: string,
    user: { id: string; role: string; locationId: string | null },
  ): Promise<WarrantyActResponseDto> {
    const warranty = await this.warrantyRepository.findById(warrantyId);
    if (!warranty) {
      throw new NotFoundException(`Garantía con ID "${warrantyId}" no encontrada`);
    }

    const originalSale = await this.saleRepository.findById(warranty.originalSaleId);
    if (!originalSale) {
      throw new NotFoundException(
        `Comprobante original de la garantía ${warranty.code} no encontrado`,
      );
    }

    if (
      (user.role === 'VENDEDOR' || user.role === 'TECNICO') &&
      warranty.locationId !== user.locationId &&
      originalSale.locationId !== user.locationId
    ) {
      throw new ForbiddenException(
        'No tienes permiso para consultar actas de garantía de otro puesto',
      );
    }

    const [replacementSale, freeTransferSale] = await Promise.all([
      warranty.replacementSaleId
        ? this.saleRepository.findById(warranty.replacementSaleId)
        : Promise.resolve(null),
      warranty.freeTransferSaleId
        ? this.saleRepository.findById(warranty.freeTransferSaleId)
        : Promise.resolve(null),
    ]);

    const receivedItems = warranty.items.map((item) => ({
      description: item.descriptionSnapshot,
      serialNumber: item.serialNumberSnapshot,
      quantity: item.quantity,
      unitPrice: item.unitPriceSnapshot,
      isGift: item.isGift,
      disposition: item.disposition,
      dispositionLabel: resolveDispositionLabel(item.disposition),
    }));

    let deliveredItems: WarrantyActDeliveredItemDto[] = [];
    if (warranty.type === 'CAMBIO_MISMO_MODELO') {
      deliveredItems = warranty.items.map((item) => ({
        description: item.descriptionSnapshot,
        serialNumber: item.replacementSerialSnapshot,
        quantity: item.quantity,
        unitPrice: item.unitPriceSnapshot,
        isGift: item.isGift,
        referenceUnitValue: null,
        sourceLocationName: item.replacementLocationName ?? warranty.locationName ?? null,
      }));
    } else if (replacementSale) {
      deliveredItems = replacementSale.items.map((item) => ({
        description: item.descriptionSnapshot,
        serialNumber: item.serialNumberSnapshot,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        isGift: item.isGift,
        referenceUnitValue: item.referenceUnitValue,
        sourceLocationName: item.sourceLocationName,
      }));
    } else if (freeTransferSale) {
      deliveredItems = freeTransferSale.items.map((item) => ({
        description: item.descriptionSnapshot,
        serialNumber: item.serialNumberSnapshot,
        quantity: item.quantity,
        unitPrice: 0,
        isGift: true,
        referenceUnitValue: item.referenceUnitValue,
        sourceLocationName: item.sourceLocationName,
      }));
    }

    const returnedPaidAmount = Number(
      warranty.items
        .reduce(
          (sum, item) =>
            item.isGift ? sum : sum + item.quantity * item.unitPriceSnapshot,
          0,
        )
        .toFixed(2),
    );
    const replacementTotalAmount = replacementSale
      ? replacementSale.totalAmount
      : 0;

    return {
      warrantyId: warranty.id,
      code: warranty.code,
      documentTitle: 'ACTA DE GARANTÍA Y RECEPCIÓN DE PRODUCTOS',
      type: warranty.type,
      typeLabel: resolveWarrantyTypeLabel(warranty.type),
      issuedAt: warranty.createdAt,
      reason: warranty.reason,
      processedByName: warranty.processedByName ?? '',
      receptionLocationName: warranty.locationName ?? '',
      company: {
        id: originalSale.companyId,
        name: originalSale.companyName ?? '',
        ruc: originalSale.companyRuc ?? '',
        address: originalSale.companyAddress ?? '',
        phone: originalSale.companyPhone ?? null,
      },
      customer: {
        docType: originalSale.customerDocType,
        docNumber: originalSale.customerDocNumber,
        name: originalSale.customerName,
        address: originalSale.customerAddress,
      },
      originalSale: {
        id: originalSale.id,
        receiptType: originalSale.receiptType,
        receiptNumber: originalSale.receiptNumber,
        issuedAt: originalSale.createdAt,
        totalAmount: originalSale.totalAmount,
      },
      receivedItems,
      deliveredItems,
      financialSummary: {
        returnedPaidAmount,
        replacementTotalAmount,
        refundAmount: warranty.refundAmount,
        extraChargedAmount: warranty.extraChargedAmount,
      },
      linkedDocuments: {
        creditNoteId: warranty.creditNoteId,
        creditNoteNumber: warranty.creditNoteNumber ?? null,
        creditNoteReasonCode: warranty.creditNoteReasonCode ?? null,
        replacementSaleId: warranty.replacementSaleId,
        replacementReceiptNumber:
          warranty.replacementReceiptNumber ?? replacementSale?.receiptNumber ?? null,
        freeTransferSaleId: warranty.freeTransferSaleId,
        freeTransferReceiptNumber:
          warranty.freeTransferReceiptNumber ?? freeTransferSale?.receiptNumber ?? null,
      },
    };
  }
}
