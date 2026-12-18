import type {
  CreditNoteEntity,
  CreditNoteReasonCodeValue,
} from '../../entities/credit-note.entity';

export const CREDIT_NOTE_REPOSITORY = Symbol('CREDIT_NOTE_REPOSITORY');

export interface CreditNoteFilterOptions {
  companyId?: string;
  originalSaleId?: string;
  locationId?: string;
  reasonCode?: CreditNoteReasonCodeValue;
  search?: string;
  startDate?: Date;
  endDate?: Date;
  page?: number;
  limit?: number;
}

export interface CreditNoteRepositoryPort {
  create(creditNote: CreditNoteEntity, tx?: unknown): Promise<CreditNoteEntity>;
  findById(id: string, tx?: unknown): Promise<CreditNoteEntity | null>;
  findAllByOriginalSaleId(
    originalSaleId: string,
    tx?: unknown,
  ): Promise<CreditNoteEntity[]>;
  findAll(
    options?: CreditNoteFilterOptions,
  ): Promise<{ items: CreditNoteEntity[]; total: number }>;
  findNextCorrelative(
    companyId: string,
    series: string,
    tx?: unknown,
  ): Promise<number>;
}
