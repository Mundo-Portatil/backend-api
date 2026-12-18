import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreditNoteEntity } from '../../domain/entities/credit-note.entity';
import { CREDIT_NOTE_REPOSITORY } from '../../domain/ports/out/credit-note-repository.port';
import type { CreditNoteRepositoryPort } from '../../domain/ports/out/credit-note-repository.port';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import {
  toSaleDetailDto,
  type SaleDetailResponseDto,
} from '../dto/sale-response.dto';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class GetSaleDetailUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
    @Inject(CREDIT_NOTE_REPOSITORY)
    private readonly creditNoteRepository: CreditNoteRepositoryPort,
  ) {}

  async execute(
    idOrReceipt: string,
    user: { id: string; role: string; locationId: string | null },
    companyId?: string,
  ): Promise<SaleDetailResponseDto> {
    const isUuid = UUID_V4_REGEX.test(idOrReceipt.trim());
    const sale = isUuid
      ? await this.saleRepository.findById(idOrReceipt.trim())
      : await this.saleRepository.findByReceiptNumber(
          idOrReceipt.trim().toUpperCase(),
          companyId,
        );

    if (!sale) {
      throw new NotFoundException(`Venta "${idOrReceipt}" no encontrada`);
    }

    if (
      (user.role === 'VENDEDOR' || user.role === 'TECNICO') &&
      sale.locationId !== user.locationId
    ) {
      throw new ForbiddenException(
        'No tienes permiso para consultar comprobantes de otro puesto',
      );
    }

    const [returnedQtyMap, warranties, creditNotes] = await Promise.all([
      this.saleRepository.findReturnedQuantitiesBySaleId(sale.id),
      this.warrantyRepository.findAllByOriginalSaleId(sale.id),
      this.creditNoteRepository.findAllByOriginalSaleId(sale.id),
    ]);

    return toSaleDetailDto(sale, {
      returnedQtyMap,
      warranties: warranties.map((w) => ({
        id: w.id,
        code: w.code,
        type: w.type,
        reason: w.reason,
        refundAmount: w.refundAmount,
        extraChargedAmount: w.extraChargedAmount,
        creditNoteId: w.creditNoteId,
        creditNoteNumber: w.creditNoteNumber ?? null,
        replacementSaleId: w.replacementSaleId,
        replacementReceiptNumber: w.replacementReceiptNumber ?? null,
        freeTransferSaleId: w.freeTransferSaleId,
        freeTransferReceiptNumber: w.freeTransferReceiptNumber ?? null,
        createdAt: w.createdAt,
      })),
      creditNotes: creditNotes.map((cn) => ({
        id: cn.id,
        creditNoteNumber: cn.creditNoteNumber,
        reasonCode: cn.reasonCode,
        sunatReasonCode: CreditNoteEntity.resolveSunatReasonCode(cn.reasonCode),
        reasonDescription: cn.reasonDescription,
        totalAmount: cn.totalAmount,
        createdAt: cn.createdAt,
      })),
    });
  }
}
