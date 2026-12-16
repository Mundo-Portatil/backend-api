export interface ModelBarcodeLabelResponseDto {
  catalogId: string;
  barcodeValue: string;
  title: string;
  specsSummary: string;
  description: string | null;
  locationName: string;
  purchasePrice: number | null;
  copyNumber: number;
  totalCopies: number;
  entryDate: Date;
  companyId?: string | null;
  companyName?: string | null;
  companyRuc?: string | null;
}
