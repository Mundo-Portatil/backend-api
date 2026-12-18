import type {
  CustomerDocTypeValue,
  ReceiptTypeValue,
  SunatStatusValue,
} from './sale.entity';

export type CreditNoteReasonCodeValue = 'DEVOLUCION_TOTAL' | 'DEVOLUCION_POR_ITEM';

export class CreditNoteEntity {
  constructor(
    public readonly id: string,
    public readonly series: string,
    public readonly correlative: number,
    public readonly creditNoteNumber: string,
    public readonly companyId: string,
    public readonly originalSaleId: string,
    public readonly reasonCode: CreditNoteReasonCodeValue,
    public readonly reasonDescription: string,
    public readonly taxableAmount: number,
    public readonly igvAmount: number,
    public readonly totalAmount: number,
    public readonly sunatStatus: SunatStatusValue,
    public readonly sunatHash: string | null,
    public readonly issuedByUserId: string,
    public readonly createdAt: Date,
    public readonly originalReceiptType?: ReceiptTypeValue,
    public readonly originalReceiptNumber?: string,
    public readonly companyName?: string,
    public readonly companyRuc?: string,
    public readonly companyAddress?: string,
    public readonly companyPhone?: string | null,
    public readonly companyReceiptTerms?: string | null,
    public readonly issuedByName?: string,
    public readonly customerDocType?: CustomerDocTypeValue,
    public readonly customerDocNumber?: string | null,
    public readonly customerName?: string,
    public readonly customerAddress?: string | null,
    public readonly originalLocationId?: string,
    public readonly warrantyId?: string | null,
    public readonly warrantyCode?: string | null,
  ) {}

  static resolveSeries(originalReceiptType: ReceiptTypeValue): string {
    switch (originalReceiptType) {
      case 'BOLETA':
        return 'BC01';
      case 'FACTURA':
        return 'FC01';
      case 'NOTA_VENTA':
        throw new Error(
          'No se puede emitir una Nota de Crédito SUNAT sobre una Nota de Venta',
        );
    }
  }

  static resolveSunatReasonCode(reasonCode: CreditNoteReasonCodeValue): '06' | '07' {
    return reasonCode === 'DEVOLUCION_TOTAL' ? '06' : '07';
  }

  static formatNumber(series: string, correlative: number): string {
    return `${series}-${String(correlative).padStart(8, '0')}`;
  }

  static calculateTaxBreakdown(rawAmount: number): {
    totalAmount: number;
    taxableAmount: number;
    igvAmount: number;
  } {
    const totalAmount = Number(rawAmount.toFixed(2));
    if (totalAmount <= 0) {
      throw new Error('El monto total de la Nota de Crédito debe ser mayor a 0');
    }
    const taxableAmount = Number((totalAmount / 1.18).toFixed(2));
    const igvAmount = Number((totalAmount - taxableAmount).toFixed(2));
    return { totalAmount, taxableAmount, igvAmount };
  }

  static create(props: {
    originalReceiptType: ReceiptTypeValue;
    correlative: number;
    companyId: string;
    originalSaleId: string;
    reasonCode: CreditNoteReasonCodeValue;
    reasonDescription: string;
    totalAmount: number;
    sunatHash?: string | null;
    issuedByUserId: string;
  }): CreditNoteEntity {
    if (!props.reasonDescription || !props.reasonDescription.trim()) {
      throw new Error('El motivo de la Nota de Crédito es obligatorio');
    }

    const series = CreditNoteEntity.resolveSeries(props.originalReceiptType);
    const creditNoteNumber = CreditNoteEntity.formatNumber(series, props.correlative);
    const { totalAmount, taxableAmount, igvAmount } =
      CreditNoteEntity.calculateTaxBreakdown(props.totalAmount);

    return new CreditNoteEntity(
      '',
      series,
      props.correlative,
      creditNoteNumber,
      props.companyId,
      props.originalSaleId,
      props.reasonCode,
      props.reasonDescription.trim(),
      taxableAmount,
      igvAmount,
      totalAmount,
      'PENDIENTE_ENVIO',
      props.sunatHash ?? null,
      props.issuedByUserId,
      new Date(),
      props.originalReceiptType,
    );
  }
}
