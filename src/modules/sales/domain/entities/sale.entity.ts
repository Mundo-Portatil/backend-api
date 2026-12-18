import { SaleItemEntity } from './sale-item.entity';

export type ReceiptTypeValue = 'BOLETA' | 'FACTURA' | 'NOTA_VENTA';
export type SaleStatusValue = 'EMITIDA' | 'DEVUELTA_PARCIAL' | 'ANULADA';
export type CustomerDocTypeValue = 'SIN_DOC' | 'DNI' | 'RUC';
export type SunatStatusValue = 'PENDIENTE_ENVIO' | 'NO_APLICA' | 'ACEPTADO_SIMULADO';
export type PaymentMethodValue =
  | 'EFECTIVO'
  | 'TARJETA'
  | 'TRANSFERENCIA'
  | 'MIXTO'
  | 'YAPE'
  | 'PLIN';

export type SinglePaymentMethodValue = Exclude<PaymentMethodValue, 'MIXTO'>;

export interface PaymentBreakdownItem {
  method: SinglePaymentMethodValue;
  amount: number;
}

export class SaleEntity {
  constructor(
    public readonly id: string,
    public readonly receiptType: ReceiptTypeValue,
    public readonly series: string,
    public readonly correlative: number,
    public readonly receiptNumber: string,
    public readonly companyId: string,
    public readonly locationId: string,
    public readonly sellerUserId: string,
    public readonly registeredByUserId: string,
    public readonly customerDocType: CustomerDocTypeValue,
    public readonly customerDocNumber: string | null,
    public readonly customerName: string,
    public readonly customerAddress: string | null,
    public readonly paymentCondition: string,
    public readonly observation: string | null,
    public readonly taxableAmount: number,
    public readonly igvAmount: number,
    public readonly totalAmount: number,
    public readonly paymentMethod: PaymentMethodValue,
    public readonly paymentBreakdown: PaymentBreakdownItem[] | null,
    public readonly status: SaleStatusValue,
    public readonly sunatStatus: SunatStatusValue,
    public readonly sunatHash: string | null,
    public readonly originalSaleId: string | null,
    public readonly voidReason: string | null,
    public readonly voidedAt: Date | null,
    public readonly voidedByUserId: string | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly items: SaleItemEntity[] = [],
    public readonly companyName?: string,
    public readonly companyRuc?: string,
    public readonly companyAddress?: string,
    public readonly companyPhone?: string | null,
    public readonly companyReceiptTerms?: string | null,
    public readonly locationName?: string,
    public readonly sellerName?: string,
    public readonly registeredByName?: string,
    public readonly isFreeTransfer: boolean = false,
    public readonly freeTransferLegend: string | null = null,
    public readonly referenceSaleId: string | null = null,
    public readonly referenceReceiptNumber?: string | null,
  ) {}

  static resolveSeries(receiptType: ReceiptTypeValue): string {
    switch (receiptType) {
      case 'BOLETA':
        return 'B001';
      case 'FACTURA':
        return 'F001';
      case 'NOTA_VENTA':
        return 'NV01';
    }
  }

  static resolveSunatStatus(receiptType: ReceiptTypeValue): SunatStatusValue {
    return receiptType === 'NOTA_VENTA' ? 'NO_APLICA' : 'PENDIENTE_ENVIO';
  }

  static formatReceiptNumber(series: string, correlative: number): string {
    return `${series}-${String(correlative).padStart(8, '0')}`;
  }

  static calculateTaxBreakdown(
    items: SaleItemEntity[],
    isFreeTransfer = false,
  ): {
    totalAmount: number;
    taxableAmount: number;
    igvAmount: number;
  } {
    if (isFreeTransfer) {
      return { totalAmount: 0, taxableAmount: 0, igvAmount: 0 };
    }
    const rawTotal = items.reduce(
      (sum, item) => (item.isGift ? sum : sum + item.subtotal),
      0,
    );
    const totalAmount = Number(rawTotal.toFixed(2));
    const taxableAmount = Number((totalAmount / 1.18).toFixed(2));
    const igvAmount = Number((totalAmount - taxableAmount).toFixed(2));
    return { totalAmount, taxableAmount, igvAmount };
  }

  static create(props: {
    receiptType: ReceiptTypeValue;
    correlative: number;
    companyId: string;
    locationId: string;
    sellerUserId: string;
    registeredByUserId: string;
    customerDocType?: CustomerDocTypeValue;
    customerDocNumber?: string | null;
    customerName?: string | null;
    customerAddress?: string | null;
    paymentCondition?: string;
    observation?: string | null;
    paymentMethod: PaymentMethodValue;
    paymentBreakdown?: PaymentBreakdownItem[] | null;
    sunatHash?: string | null;
    originalSaleId?: string | null;
    isFreeTransfer?: boolean;
    freeTransferLegend?: string | null;
    referenceSaleId?: string | null;
    items: SaleItemEntity[];
  }): SaleEntity {
    if (!props.items || props.items.length === 0) {
      throw new Error('La venta debe incluir al menos una línea de detalle');
    }

    const isFreeTransfer = Boolean(props.isFreeTransfer);
    const series = SaleEntity.resolveSeries(props.receiptType);
    const receiptNumber = SaleEntity.formatReceiptNumber(series, props.correlative);
    const sunatStatus = SaleEntity.resolveSunatStatus(props.receiptType);
    const { totalAmount, taxableAmount, igvAmount } = SaleEntity.calculateTaxBreakdown(
      props.items,
      isFreeTransfer,
    );
    const now = new Date();

    const normalizedBreakdown: PaymentBreakdownItem[] = isFreeTransfer
      ? []
      : props.paymentBreakdown && props.paymentBreakdown.length > 0
        ? props.paymentBreakdown.map((p) => ({
            method: p.method,
            amount: Number(p.amount.toFixed(2)),
          }))
        : props.paymentMethod === 'MIXTO'
          ? []
          : [{ method: props.paymentMethod, amount: totalAmount }];

    const paymentCondition = isFreeTransfer
      ? 'GRATUITO'
      : props.paymentCondition?.trim() || 'CONTADO';

    const freeTransferLegend = isFreeTransfer
      ? props.freeTransferLegend?.trim() ||
        'TRANSFERENCIA GRATUITA DE UN BIEN Y/O SERVICIO PRESTADO GRATUITAMENTE'
      : null;

    return new SaleEntity(
      '',
      props.receiptType,
      series,
      props.correlative,
      receiptNumber,
      props.companyId,
      props.locationId,
      props.sellerUserId,
      props.registeredByUserId,
      props.customerDocType ?? 'SIN_DOC',
      props.customerDocNumber?.trim() || null,
      props.customerName?.trim() ?? '',
      props.customerAddress?.trim() || null,
      paymentCondition,
      props.observation?.trim() || null,
      taxableAmount,
      igvAmount,
      totalAmount,
      props.paymentMethod,
      normalizedBreakdown,
      'EMITIDA',
      sunatStatus,
      props.sunatHash ?? null,
      props.originalSaleId ?? null,
      null,
      null,
      null,
      now,
      now,
      props.items,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      isFreeTransfer,
      freeTransferLegend,
      props.referenceSaleId ?? null,
      null,
    );
  }

  applyReturnStatus(
    nextStatus: 'DEVUELTA_PARCIAL' | 'ANULADA',
    reason: string,
    userId: string,
  ): SaleEntity {
    if (this.status === 'ANULADA') {
      throw new Error(`El comprobante ${this.receiptNumber} ya se encuentra anulado`);
    }
    if (!reason || !reason.trim()) {
      throw new Error('El motivo de devolución/anulación es obligatorio');
    }

    const now = new Date();
    const isFullVoid = nextStatus === 'ANULADA';

    return new SaleEntity(
      this.id,
      this.receiptType,
      this.series,
      this.correlative,
      this.receiptNumber,
      this.companyId,
      this.locationId,
      this.sellerUserId,
      this.registeredByUserId,
      this.customerDocType,
      this.customerDocNumber,
      this.customerName,
      this.customerAddress,
      this.paymentCondition,
      this.observation,
      this.taxableAmount,
      this.igvAmount,
      this.totalAmount,
      this.paymentMethod,
      this.paymentBreakdown,
      nextStatus,
      this.sunatStatus,
      this.sunatHash,
      this.originalSaleId,
      reason.trim(),
      isFullVoid ? now : this.voidedAt,
      isFullVoid ? userId : this.voidedByUserId,
      this.createdAt,
      now,
      this.items,
      this.companyName,
      this.companyRuc,
      this.companyAddress,
      this.companyPhone,
      this.companyReceiptTerms,
      this.locationName,
      this.sellerName,
      this.registeredByName,
      this.isFreeTransfer,
      this.freeTransferLegend,
      this.referenceSaleId,
      this.referenceReceiptNumber,
    );
  }

  void(reason: string, voidedByUserId: string): SaleEntity {
    return this.applyReturnStatus('ANULADA', reason, voidedByUserId);
  }
}
