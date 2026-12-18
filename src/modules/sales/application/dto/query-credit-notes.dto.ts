import type { CreditNoteReasonCodeValue } from '../../domain/entities/credit-note.entity';

export interface QueryCreditNotesDto {
  companyId?: string;
  originalSaleId?: string;
  reasonCode?: CreditNoteReasonCodeValue;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}
