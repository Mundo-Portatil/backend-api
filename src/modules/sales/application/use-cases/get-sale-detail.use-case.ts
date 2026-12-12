import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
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

    return toSaleDetailDto(sale);
  }
}
