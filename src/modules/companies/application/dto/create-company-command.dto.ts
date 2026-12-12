export interface CreateCompanyCommandDto {
  name: string;
  ruc: string;
  address: string;
  phone?: string | null;
  receiptTerms?: string | null;
  active?: boolean;
}
