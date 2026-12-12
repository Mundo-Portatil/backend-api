import { Inject, Injectable } from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import type { QuerySalesDto } from '../dto/query-sales.dto';
import {
  toSaleSummaryDto,
  type SaleSummaryResponseDto,
} from '../dto/sale-response.dto';

@Injectable()
export class GetSalesUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
  ) {}

  async execute(
    query: QuerySalesDto,
    user: { id: string; role: string; locationId: string | null },
  ): Promise<{
    items: SaleSummaryResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, Math.min(100, query.limit ?? 20));

    const isRestrictedRole = user.role === 'VENDEDOR' || user.role === 'TECNICO';
    const scopedLocationId = isRestrictedRole
      ? (user.locationId ?? '__NONE__')
      : query.locationId;

    const result = await this.saleRepository.findAll({
      search: query.search,
      companyId: query.companyId,
      locationId: scopedLocationId,
      sellerUserId: query.sellerUserId,
      receiptType: query.receiptType,
      status: query.status,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page,
      limit,
    });

    return {
      items: result.items.map(toSaleSummaryDto),
      total: result.total,
      page,
      limit,
    };
  }
}
