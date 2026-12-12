export interface CompanyResponseDto {
  id: string;
  name: string;
  ruc: string;
  address: string;
  phone: string | null;
  receiptTerms: string | null;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}
