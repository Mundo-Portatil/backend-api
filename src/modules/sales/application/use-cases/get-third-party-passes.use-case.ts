import { Inject, Injectable } from '@nestjs/common';
import { SALE_REPOSITORY } from '../../domain/ports/out/sale-repository.port';
import type { SaleRepositoryPort } from '../../domain/ports/out/sale-repository.port';
import type { QueryThirdPartyPassesDto } from '../dto/query-third-party-passes.dto';
import type { ThirdPartyPassResponseDto } from '../dto/third-party-pass-response.dto';

@Injectable()
export class GetThirdPartyPassesUseCase {
  constructor(
    @Inject(SALE_REPOSITORY)
    private readonly saleRepository: SaleRepositoryPort,
  ) {}

  async execute(query: QueryThirdPartyPassesDto): Promise<{
    items: ThirdPartyPassResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, Math.min(100, query.limit ?? 20));

    const result = await this.saleRepository.findThirdPartyPasses({
      paid: query.paid,
      passOriginStore: query.passOriginStore,
      companyId: query.companyId,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page,
      limit,
    });

    return {
      items: result.items.map((row) => ({
        saleItemId: row.saleItem.id,
        saleId: row.saleId,
        receiptNumber: row.receiptNumber,
        saleStatus: row.saleStatus,
        saleDate: row.saleDate,
        companyId: row.companyId,
        companyName: row.companyName,
        locationId: row.locationId,
        locationName: row.locationName,
        sellerUserId: row.sellerUserId,
        sellerName: row.sellerName,
        passOriginStore: row.saleItem.passOriginStore ?? '',
        passBrand: row.saleItem.passBrand ?? '',
        passModel: row.saleItem.passModel ?? '',
        serialNumber: row.saleItem.serialNumberSnapshot,
        quantity: row.saleItem.quantity,
        unitPrice: row.saleItem.unitPrice,
        subtotal: row.saleItem.subtotal,
        passAgreedCost: row.saleItem.passAgreedCost,
        passPaid: row.saleItem.passPaid,
        passPaidAt: row.saleItem.passPaidAt,
        passPaidNotes: row.saleItem.passPaidNotes,
      })),
      total: result.total,
      page,
      limit,
    };
  }
}
