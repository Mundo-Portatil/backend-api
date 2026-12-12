import { Inject, Injectable } from '@nestjs/common';
import { WARRANTY_REPOSITORY } from '../../domain/ports/out/warranty-repository.port';
import type { WarrantyRepositoryPort } from '../../domain/ports/out/warranty-repository.port';
import type { QueryWarrantiesDto } from '../dto/query-warranties.dto';
import type { WarrantyResponseDto } from '../dto/warranty-response.dto';

@Injectable()
export class GetWarrantiesUseCase {
  constructor(
    @Inject(WARRANTY_REPOSITORY)
    private readonly warrantyRepository: WarrantyRepositoryPort,
  ) {}

  async execute(
    query: QueryWarrantiesDto,
    user: { id: string; role: string; locationId: string | null },
  ): Promise<{
    items: WarrantyResponseDto[];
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

    const result = await this.warrantyRepository.findAll({
      type: query.type,
      locationId: scopedLocationId,
      search: query.search,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page,
      limit,
    });

    return {
      items: result.items.map((w) => ({
        id: w.id,
        code: w.code,
        type: w.type,
        originalSaleId: w.originalSaleId,
        originalReceiptNumber: w.originalReceiptNumber ?? '',
        replacementSaleId: w.replacementSaleId,
        replacementReceiptNumber: w.replacementReceiptNumber ?? null,
        returnedHardwareItemId: w.returnedHardwareItemId,
        returnedSerialNumber: w.returnedSerialNumber ?? '',
        reason: w.reason,
        refundAmount: w.refundAmount,
        extraChargedAmount: w.extraChargedAmount,
        processedByUserId: w.processedByUserId,
        processedByName: w.processedByName ?? '',
        locationId: w.locationId,
        locationName: w.locationName ?? '',
        createdAt: w.createdAt,
      })),
      total: result.total,
      page,
      limit,
    };
  }
}
