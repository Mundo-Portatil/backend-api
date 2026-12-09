import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import { AUDIT_LOG_PORT } from '../../../../shared/domain/ports/audit-log.port';
import type { AuditLogPort } from '../../../../shared/domain/ports/audit-log.port';
import type { PayThirdPartyPassCommandDto } from '../dto/pay-third-party-pass-command.dto';
import type { ThirdPartyPassResponseDto } from '../dto/third-party-pass-response.dto';

@Injectable()
export class PayThirdPartyPassUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
    @Inject(AUDIT_LOG_PORT)
    private readonly auditLogPort: AuditLogPort,
  ) {}

  async execute(
    saleItemId: string,
    dto: PayThirdPartyPassCommandDto,
    authorUserId?: string,
    ipAddress?: string,
  ): Promise<ThirdPartyPassResponseDto> {
    const found = await this.saleRepository.findSaleItemById(saleItemId);
    if (!found) {
      throw new NotFoundException(`Línea de venta con ID "${saleItemId}" no encontrada`);
    }

    if (!found.saleItem.isThirdPartyPass) {
      throw new BadRequestException(
        'La línea especificada no corresponde a un producto por pase de terceros',
      );
    }

    if (found.saleStatus === 'ANULADA') {
      throw new BadRequestException(
        `No se puede liquidar el pase porque el comprobante ${found.receiptNumber} fue anulado`,
      );
    }

    if (found.saleItem.passPaid) {
      throw new ConflictException('Este pase de tercero ya fue marcado como pagado');
    }

    if (dto.passAgreedCost !== undefined && dto.passAgreedCost < 0) {
      throw new BadRequestException('El costo acordado no puede ser negativo');
    }

    const updatedEntity = found.saleItem.markPassPaid(
      dto.passPaidNotes,
      dto.passAgreedCost,
    );
    const saved = await this.saleRepository.markThirdPartyPassPaid(updatedEntity);

    await this.auditLogPort.record({
      userId: authorUserId,
      action: 'THIRD_PARTY_PASS_PAID',
      module: 'sales',
      payload: {
        saleItemId: saved.id,
        saleId: found.saleId,
        receiptNumber: found.receiptNumber,
        passOriginStore: saved.passOriginStore,
        passBrand: saved.passBrand,
        passModel: saved.passModel,
        passAgreedCost: saved.passAgreedCost,
        passPaidNotes: saved.passPaidNotes,
      },
      ipAddress,
    });

    return {
      saleItemId: saved.id,
      saleId: found.saleId,
      receiptNumber: found.receiptNumber,
      saleStatus: found.saleStatus,
      saleDate: found.saleDate,
      companyId: found.companyId,
      companyName: found.companyName,
      locationId: found.locationId,
      locationName: found.locationName,
      sellerUserId: found.sellerUserId,
      sellerName: found.sellerName,
      passOriginStore: saved.passOriginStore ?? '',
      passBrand: saved.passBrand ?? '',
      passModel: saved.passModel ?? '',
      serialNumber: saved.serialNumberSnapshot,
      quantity: saved.quantity,
      unitPrice: saved.unitPrice,
      subtotal: saved.subtotal,
      passAgreedCost: saved.passAgreedCost,
      passPaid: saved.passPaid,
      passPaidAt: saved.passPaidAt,
      passPaidNotes: saved.passPaidNotes,
    };
  }
}
