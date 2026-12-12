export interface PrintModelBarcodeLabelsCommandDto {
  catalogId: string;
  copies: number;
  locationId?: string;
  companyId?: string;
}
