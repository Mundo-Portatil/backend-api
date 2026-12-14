export interface UnifiedInboundSerialEntryCommandDto {
  serialNumber: string;
  color?: string;
  companyId: string;
}

export interface UnifiedInboundItemCommandDto {
  catalogId: string;
  quantity: number;
  hasSerialNumbers: boolean;
  companyId?: string;
  serialEntries?: UnifiedInboundSerialEntryCommandDto[];
  serialNumbers?: string[]; // Compatibilidad transitoria si viene sin color/empresa
  purchasePrice?: number | null;
}

export interface UnifiedInboundCommandDto {
  locationId?: string;
  items: UnifiedInboundItemCommandDto[];
  notes?: string;
}
