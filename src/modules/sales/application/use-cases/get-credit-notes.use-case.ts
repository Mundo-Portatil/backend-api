import { Inject, Injectable } from '@nestjs/common';
import { CREDIT_NOTE_REPOSITORY } from '../../domain/ports/out/credit-note-repository.port';
import type { CreditNoteRepositoryPort } from '../../domain/ports/out/credit-note-repository.port';
import {
  toCreditNoteSummaryDto,
  type CreditNoteSummaryResponseDto,
} from '../dto/credit-note-response.dto';
import type { QueryCreditNotesDto } from '../dto/query-credit-notes.dto';

@Injectable()
export class GetCreditNotesUseCase {
  constructor(
    @Inject(CREDIT_NOTE_REPOSITORY)
    private readonly creditNoteRepository: CreditNoteRepositoryPort,
  ) {}

  async execute(
    query: QueryCreditNotesDto,
    user: { id: string; role: string; locationId: string | null },
  ): Promise<{
    items: CreditNoteSummaryResponseDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.max(1, Math.min(100, query.limit ?? 20));

    const isRestrictedRole = user.role === 'VENDEDOR' || user.role === 'TECNICO';
    const scopedLocationId = isRestrictedRole
      ? (user.locationId ?? '__NONE__')
      : undefined;

    const result = await this.creditNoteRepository.findAll({
      companyId: query.companyId,
      originalSaleId: query.originalSaleId,
      locationId: scopedLocationId,
      reasonCode: query.reasonCode,
      search: query.search,
      startDate: query.startDate ? new Date(query.startDate) : undefined,
      endDate: query.endDate ? new Date(query.endDate) : undefined,
      page,
      limit,
    });

    return {
      items: result.items.map(toCreditNoteSummaryDto),
      total: result.total,
      page,
      limit,
    };
  }
}
