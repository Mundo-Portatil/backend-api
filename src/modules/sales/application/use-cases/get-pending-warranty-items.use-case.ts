import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import type { PendingWarrantyItemResponseDto } from '../dto/pending-warranty-item-response.dto';
import type { QueryPendingWarrantyItemsDto } from '../dto/query-pending-warranty-items.dto';

@Injectable()
export class GetPendingWarrantyItemsUseCase {
  constructor(
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
  ) {}

  async execute(
    query: QueryPendingWarrantyItemsDto,
    user: { id: string; role: string },
  ): Promise<{
    items: PendingWarrantyItemResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    if (user.role !== 'ADMIN' && user.role !== 'ENCARGADO_ALMACEN') {
      throw new ForbiddenException(
        'Solo ADMIN y ENCARGADO_ALMACEN pueden consultar la bandeja de productos en garantía',
      );
    }

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, Math.min(100, query.limit ?? 20));
    const resolutionStatus = query.resolutionStatus ?? 'PENDIENTE';

    const result = await this.warrantyRepository.findPendingItems({
      resolutionStatus,
      locationId: query.locationId,
      companyId: query.companyId,
      search: query.search,
      page,
      limit,
    });

    return {
      items: result.items,
      total: result.total,
      page,
      limit,
    };
  }
}
