export interface BarcodeLabelResponseDto {
  hardwareItemId: string;
  barcodeValue: string;
  title: string;
  specsSummary: string;
  description: string | null;
  locationName: string;
  purchasePrice: number | null;
  entryDate: Date;
  color: string | null;
  companyName: string | null;
  companyRuc: string | null;
}
